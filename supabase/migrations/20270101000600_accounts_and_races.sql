-- Usernames that cannot be duplicated, squatted or impersonated, and actions that stay correct when people act at the same moment.

-- ───────────────────────────── Names ─────────────────────────────
-- A name someone gives up stays theirs for 90 days, so nobody can step into it straight away.
create table private.held_usernames (
  name text primary key check (name = lower(name)),
  user_id uuid not null references public.profiles (id) on delete cascade,
  released_at timestamptz not null default now()
);
create index held_usernames_user_idx on private.held_usernames (user_id);
alter table private.held_usernames enable row level security;
revoke all on private.held_usernames from public;

create function private.username_state(p_username text, p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_username is null or p_username !~ '^[A-Za-z0-9_]{3,20}$' then 'invalid'
    when regexp_replace(lower(p_username), '[_0-9]', '', 'g') = any (array['admin', 'administrator', 'moderator', 'mod', 'support', 'help', 'helpdesk', 'staff',
      'official', 'system', 'root', 'security', 'ffl', 'fflofficial', 'ffladmin', 'fflsupport', 'fantasyfitness', 'fantasyfitnessleague', 'former', 'formerplayer', 'deleted', 'null', 'undefined'])
      or lower(p_username) like 'former\_%' then 'reserved'
    when exists (select 1 from public.profiles where lower(username) = lower(p_username) and id is distinct from p_user)
      or exists (select 1 from private.held_usernames where name = lower(p_username) and user_id is distinct from p_user and released_at > now() - interval '90 days') then 'taken'
    else 'free' end
$$;

-- Takes a lock on the name until the transaction ends, so two people asking for it are dealt with one after the other.
create function private.claim_username(p_username text, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ffl_username:' || lower(coalesce(p_username, '')), 0));
  case private.username_state(p_username, p_user)
    when 'invalid' then raise exception 'Usernames use 3 to 20 letters, numbers or underscores.';
    when 'reserved' then raise exception 'That username is reserved. Choose another.';
    when 'taken' then raise exception 'That username is taken. Choose another.';
    else delete from private.held_usernames where name = lower(p_username);
  end case;
end $$;

-- Removes invisible and control characters, so a name cannot look blank or hide a copy of somebody else's.
create function private.clean_name(p text) returns text
language sql immutable set search_path = '' as $$
  select case when regexp_replace(v, '[\u200C\u200D\s]', '', 'g') = '' then '' else v end
  from (select btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[\u0001-\u0008\u000E-\u001F\u007F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0]', '', 'g'), '\s+', ' ', 'g')) as v) x
$$;

-- The sign-up form asks this before sending. It answers only whether a name can be used.
create function public.username_status(p_username text) returns text
language sql stable security definer set search_path = '' as $$ select private.username_state(p_username, auth.uid()) $$;

-- A requested name is now used exactly or refused. A refusal undoes the whole sign-up, so no half-made account is left.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')), ''); v_display text;
begin
  if v_name is null then v_name := 'player' || (floor(random() * 900000000) + 100000000)::bigint; end if; -- accounts made outside the sign-up form
  perform private.claim_username(v_name, new.id);
  v_display := left(private.clean_name(new.raw_user_meta_data ->> 'display_name'), 40);
  insert into public.profiles (id, auth_user_id, username, display_name) values (new.id, new.id, v_name, coalesce(nullif(btrim(v_display), ''), v_name));
  insert into public.privacy_settings (user_id) values (new.id);
  return new;
end $$;

create function private.hold_username() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null then
    delete from private.held_usernames where user_id = old.id;
  elsif lower(new.username) <> lower(old.username) then
    insert into private.held_usernames (name, user_id) values (lower(old.username), old.id)
    on conflict (name) do update set user_id = excluded.user_id, released_at = now();
  end if;
  return new;
end $$;
create trigger hold_username after update of username on public.profiles for each row when (not old.is_demo) execute function private.hold_username();

create or replace function public.update_profile(p_username text, p_display_name text, p_bio text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); v_old text; v_display text := private.clean_name(p_display_name);
begin
  select username into v_old from public.profiles where id = me for update;
  if lower(coalesce(p_username, '')) <> lower(v_old) then
    if (select count(*) from private.held_usernames where user_id = me and released_at > now() - interval '90 days' and name <> lower(p_username)) >= 3 then
      raise exception 'You have changed your username three times recently. Keep this one for now.';
    end if;
    perform private.claim_username(p_username, me);
  end if;
  if char_length(v_display) not between 1 and 40 then raise exception 'Enter a display name of up to 40 characters.'; end if;
  if char_length(coalesce(p_bio, '')) > 200 then raise exception 'Keep your bio under 200 characters.'; end if;
  update public.profiles set username = p_username, display_name = v_display, bio = btrim(coalesce(p_bio, '')), updated_at = now() where id = me;
end $$;

-- ───────────────────────────── Membership ─────────────────────────────
-- Someone who comes back during a season carries on where they left off. Gameweeks they missed stay at 0.
create function private.resume_season(p_league uuid, p_user uuid) returns void
language sql security definer set search_path = '' as $$
  update public.season_players sp set status = 'active' from public.seasons s
  where sp.season_id = s.id and s.league_id = p_league and s.status = 'active' and sp.user_id = p_user and sp.status = 'withdrawn'
$$;

create or replace function public.join_league(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); t record; l public.leagues; v_inv public.invitations; m public.league_members; v_status text; v_name text;
begin
  select * into t from private.try_code(me, p_code);
  if t.error is not null then return jsonb_build_object('error', t.error); end if;
  v_inv := t.invitation;
  select * into l from public.leagues where id = v_inv.league_id for update;
  select * into m from public.league_members where league_id = l.id and user_id = me;
  if m.status in ('active', 'pending') then return jsonb_build_object('league_id', l.id, 'status', m.status); end if;
  if (select count(*) from public.league_members where league_id = l.id and status = 'active') >= 100 then
    return jsonb_build_object('error', 'This league is full.');
  end if;
  -- Count the use under the league's lock: the last place may have gone while this request waited.
  update public.invitations set uses = uses + 1 where id = v_inv.id and revoked_at is null and (max_uses is null or uses < max_uses);
  if not found then return jsonb_build_object('error', 'That invitation has just been used up. Ask for a new one.'); end if;
  -- Someone who was removed or turned down always needs an administrator to let them back in.
  v_status := case when l.requires_approval or m.status in ('removed', 'rejected') then 'pending' else 'active' end;
  insert into public.league_members (league_id, user_id, role, status, joined_at)
  values (l.id, me, 'member', v_status, case when v_status = 'active' then now() end)
  on conflict (league_id, user_id) do update set role = 'member', status = excluded.status, requested_at = now(), joined_at = excluded.joined_at, ended_at = null;
  select display_name into v_name from public.profiles where id = me;
  if v_status = 'active' then
    perform private.resume_season(l.id, me);
    perform private.activity(l.id, null, 'member_joined', me);
    perform private.notify_admins(l.id, v_name || ' joined ' || l.name, '', '/admin/members');
  else
    perform private.notify_admins(l.id, v_name || ' wants to join ' || l.name, 'Approve or decline the request.', '/admin/members');
  end if;
  return jsonb_build_object('league_id', l.id, 'status', v_status);
end $$;

create or replace function public.decide_membership(p_member uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.league_members; me uuid; l public.leagues;
begin
  select * into m from public.league_members where id = p_member for update;
  me := private.require_admin(m.league_id);
  if m.status <> 'pending' then raise exception 'This request has already been dealt with.'; end if;
  select * into l from public.leagues where id = m.league_id;
  update public.league_members set status = case when p_accept then 'active' else 'rejected' end, joined_at = case when p_accept then now() end where id = m.id;
  perform private.audit(m.league_id, me, case when p_accept then 'member_approved' else 'member_rejected' end, m.user_id);
  if p_accept then
    perform private.resume_season(m.league_id, m.user_id);
    perform private.activity(m.league_id, null, 'member_joined', m.user_id);
    perform private.notify(m.user_id, m.league_id, 'You are in: ' || l.name, 'Your request to join was approved.', '/league');
  else
    perform private.notify(m.user_id, m.league_id, l.name || ' declined your request', 'Ask the person who invited you if you think this is a mistake.', '/leagues');
  end if;
end $$;

-- ───────────────────────────── Locks ─────────────────────────────
-- Everything that touches a check-in locks its gameweek first. One fixed order means two administrators, or a player
-- saving while an administrator approves, wait for each other instead of colliding.
create or replace function private.admin_checkin(p_checkin uuid) returns public.checkins
language plpgsql security definer set search_path = '' as $$
declare c public.checkins; v_league uuid; me uuid;
begin
  perform 1 from public.gameweeks where id = (select gameweek_id from public.checkins where id = p_checkin) for update;
  select * into c from public.checkins where id = p_checkin for update;
  v_league := private.season_league(c.season_id);
  me := private.require_admin(v_league);
  if (select status from public.seasons where id = c.season_id) <> 'active' then raise exception 'This season has finished, so its results are final.'; end if;
  if c.user_id = me and private.other_admins(v_league, me) then raise exception 'Another administrator has to review your own check-in.'; end if;
  return c;
end $$;

create or replace function public.approve_all(p_gameweek uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare gw public.gameweeks; v_league uuid; me uuid; r record; n int := 0;
begin
  select season_id into gw.season_id from public.gameweeks where id = p_gameweek;
  v_league := private.season_league(gw.season_id);
  me := private.require_admin(v_league);
  select * into gw from public.gameweeks where id = p_gameweek for update;
  for r in select id from public.checkins where gameweek_id = gw.id and status = 'submitted' and reopen_requested_at is null
      and (user_id <> me or not private.other_admins(v_league, me)) loop
    perform public.approve_checkin(r.id); n := n + 1;
  end loop;
  return n;
end $$;

-- ───────────────────────────── Notifications ─────────────────────────────
create function public.read_notification(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where id = p_id and user_id = auth.uid() and read_at is null
$$;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.username_state(text, uuid), private.claim_username(text, uuid), private.clean_name(text), private.hold_username(), private.resume_season(uuid, uuid) from authenticated;
revoke execute on function public.username_status(text), public.read_notification(bigint) from public, anon, authenticated;
grant execute on function public.username_status(text) to anon, authenticated;
grant execute on function public.read_notification(bigint) to authenticated;
