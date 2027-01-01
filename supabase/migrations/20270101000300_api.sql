-- The public API. Each function checks who is calling, validates its input and then changes data.
-- Errors raised without an errcode carry messages that are safe to show to the user.

-- ───────────────────────────── Accounts ─────────────────────────────
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_base text; v_name text; v_display text; i int := 0;
begin
  v_base := left(regexp_replace(coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), 'player'), '[^A-Za-z0-9_]', '', 'g'), 20);
  if char_length(v_base) < 3 then v_base := 'player'; end if;
  v_name := v_base;
  while exists (select 1 from public.profiles where lower(username) = lower(v_name)) loop
    i := i + 1;
    v_name := left(v_base, 15) || (floor(random() * 90000) + 10000)::int;
    if i > 20 then raise exception 'Could not find a free username.'; end if;
  end loop;
  v_display := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
  insert into public.profiles (id, auth_user_id, username, display_name)
  values (new.id, new.id, v_name, coalesce(nullif(v_display, ''), v_name));
  insert into public.privacy_settings (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

create function public.update_profile(p_username text, p_display_name text, p_bio text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  if p_username !~ '^[A-Za-z0-9_]{3,20}$' then raise exception 'Usernames use 3 to 20 letters, numbers or underscores.'; end if;
  if char_length(btrim(coalesce(p_display_name, ''))) not between 1 and 40 then raise exception 'Enter a display name of up to 40 characters.'; end if;
  if char_length(coalesce(p_bio, '')) > 200 then raise exception 'Keep your bio under 200 characters.'; end if;
  if exists (select 1 from public.profiles where lower(username) = lower(p_username) and id <> me) then raise exception 'That username is taken.'; end if;
  update public.profiles set username = p_username, display_name = btrim(p_display_name), bio = btrim(coalesce(p_bio, '')), updated_at = now() where id = me;
end $$;

create function public.set_avatar(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  if p_path is not null and (p_path not like me || '/%' or p_path like '%..%') then raise exception 'Invalid picture.'; end if;
  update public.profiles set avatar_path = p_path, avatar_updated_at = now() where id = me;
end $$;

create function public.update_privacy(p_weight text, p_measurements text, p_photos text, p_stats text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  update public.privacy_settings set weight = p_weight, measurements = p_measurements, photos = p_photos, stats = p_stats, updated_at = now()
  where user_id = me;
end $$;

-- Removes weights, measurements and notes everywhere. Points already earned stay as they are.
-- The app deletes the photo files from storage first; this removes their records.
create function public.erase_body_data() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  delete from public.checkin_photos where user_id = me;
  delete from public.checkin_revision_private where user_id = me;
  update public.checkin_private set weight_kg = null, metric_value = null, measurements = '{}', notes = null where user_id = me;
  update public.checkins set weight_change_pct = null where user_id = me;
  delete from public.goal_private gp using public.goals g, public.seasons s
    where gp.goal_id = g.id and s.id = g.season_id and g.user_id = me and s.status in ('completed', 'cancelled');
end $$;

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); r record;
begin
  if exists (select 1 from public.leagues l where l.owner_id = me and not l.is_demo and exists (
      select 1 from public.league_members m where m.league_id = l.id and m.user_id <> me and m.status = 'active')) then
    raise exception 'You own a league with other members. Transfer ownership first.';
  end if;
  delete from public.leagues where owner_id = me and is_demo;
  perform public.erase_body_data();
  delete from public.goal_private where user_id = me;
  delete from public.strength_logs where user_id = me;
  for r in select * from public.league_members where user_id = me and status in ('active', 'pending') loop
    perform private.end_membership(r.id, 'left', me);
  end loop;
  update public.goals set objective = 'Removed', nutrition_objective = 'Removed', strength_targets = '[]', change_reason = null where user_id = me;
  delete from public.notifications where user_id = me;
  delete from public.privacy_settings where user_id = me;
  update public.profiles set username = 'former_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), display_name = 'Former player',
    bio = '', avatar_path = null, deleted_at = now() where id = me;
  delete from auth.users where id = me;
end $$;

create function public.mark_notifications_read() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
end $$;

-- ───────────────────────────── Leagues and membership ─────────────────────────────
create function private.check_league_input(p_name text, p_description text, p_timezone text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 3 and 50 then raise exception 'League names use 3 to 50 characters.'; end if;
  if char_length(coalesce(p_description, '')) > 300 then raise exception 'Keep the description under 300 characters.'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then raise exception 'Choose a valid time zone.'; end if;
end $$;

create function private.new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare b bytea; v text; i int;
begin
  loop
    b := uuid_send(gen_random_uuid()); v := '';
    foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
      v := v || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b, i) % 32 + 1, 1);
    end loop;
    exit when not exists (select 1 from public.invitations where code = v);
  end loop;
  return v;
end $$;

create function public.create_league(p_name text, p_description text default '', p_timezone text default 'Europe/London',
  p_requires_approval boolean default false, p_auto_approve boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); v_id uuid;
begin
  perform private.check_league_input(p_name, p_description, p_timezone);
  if (select count(*) from public.leagues where owner_id = me and archived_at is null and not is_demo) >= 20 then raise exception 'You can own up to 20 leagues.'; end if;
  insert into public.leagues (name, description, owner_id, timezone, requires_approval, auto_approve)
  values (btrim(p_name), btrim(coalesce(p_description, '')), me, p_timezone, coalesce(p_requires_approval, false), coalesce(p_auto_approve, false)) returning id into v_id;
  insert into public.league_members (league_id, user_id, role, status, joined_at) values (v_id, me, 'owner', 'active', now());
  insert into public.scoring_configs (league_id, created_by) values (v_id, me);
  insert into public.invitations (league_id, code, created_by) values (v_id, private.new_code(), me);
  perform private.audit(v_id, me, 'league_created');
  perform private.activity(v_id, null, 'league_created', me);
  return v_id;
end $$;

create function private.require_open_league(p_league uuid) returns public.leagues
language plpgsql stable security definer set search_path = '' as $$
declare l public.leagues;
begin
  select * into l from public.leagues where id = p_league;
  if l.id is null then raise exception 'League not found.'; end if;
  if l.archived_at is not null then raise exception 'This league is archived. Restore it first.'; end if;
  return l;
end $$;

create function public.update_league(p_league uuid, p_name text, p_description text, p_timezone text, p_requires_approval boolean, p_auto_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin(p_league); l public.leagues := private.require_open_league(p_league);
begin
  perform private.check_league_input(p_name, p_description, p_timezone);
  if p_timezone <> l.timezone and exists (select 1 from public.seasons where league_id = l.id and status = 'active') then
    raise exception 'The time zone cannot change during a season.';
  end if;
  update public.leagues set name = btrim(p_name), description = btrim(coalesce(p_description, '')), timezone = p_timezone,
    requires_approval = p_requires_approval, auto_approve = p_auto_approve where id = l.id;
  perform private.build_gameweeks(id) from public.seasons where league_id = l.id and status = 'setup';
  perform private.audit(l.id, me, 'league_updated', null, jsonb_build_object('name', p_name, 'timezone', p_timezone,
    'requires_approval', p_requires_approval, 'auto_approve', p_auto_approve));
end $$;

create function public.archive_league(p_league uuid, p_archived boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.is_owner(p_league) then raise exception 'Only the league owner can do that.'; end if;
  if p_archived and exists (select 1 from public.seasons where league_id = p_league and status = 'active') then raise exception 'End the current season first.'; end if;
  update public.leagues set archived_at = case when p_archived then now() end where id = p_league;
  perform private.audit(p_league, auth.uid(), case when p_archived then 'league_archived' else 'league_restored' end);
end $$;

create function public.create_invitation(p_league uuid, p_max_uses int default null, p_expires_days int default null) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin(p_league); l public.leagues := private.require_open_league(p_league); v text;
begin
  if l.is_demo then raise exception 'Demo leagues cannot take real players.'; end if;
  if p_max_uses not between 1 and 500 then raise exception 'Uses must be between 1 and 500.'; end if;
  if p_expires_days not between 1 and 365 then raise exception 'Expiry must be between 1 and 365 days.'; end if;
  insert into public.invitations (league_id, code, created_by, max_uses, expires_at)
  values (l.id, private.new_code(), me, p_max_uses, now() + make_interval(days => p_expires_days)) returning code into v;
  perform private.audit(l.id, me, 'invitation_created', null, jsonb_build_object('max_uses', p_max_uses, 'expires_days', p_expires_days));
  return v;
end $$;

create function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.invitations; me uuid;
begin
  select * into i from public.invitations where id = p_invitation;
  me := private.require_admin(i.league_id);
  update public.invitations set revoked_at = now() where id = i.id and revoked_at is null;
  perform private.audit(i.league_id, me, 'invitation_revoked');
end $$;

create function private.find_invitation(p_code text) returns public.invitations
language sql stable security definer set search_path = '' as $$
  select i.* from public.invitations i join public.leagues l on l.id = i.league_id
  where i.code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) and i.revoked_at is null
    and (i.expires_at is null or i.expires_at > now()) and (i.max_uses is null or i.uses < i.max_uses)
    and l.archived_at is null and not l.is_demo
$$;

-- Wrong codes are counted, so codes cannot be guessed by brute force.
-- These two return an error field instead of raising, because raising would undo the count.
create function private.try_code(p_user uuid, p_code text, out invitation public.invitations, out error text)
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from private.join_attempts where user_id = p_user and attempted_at > now() - interval '1 hour') >= 20 then
    error := 'Too many wrong codes. Try again in an hour.'; return;
  end if;
  invitation := private.find_invitation(p_code);
  if invitation.id is null then
    insert into private.join_attempts (user_id) values (p_user);
    delete from private.join_attempts where attempted_at < now() - interval '1 day';
    error := 'That invitation is not valid. It may have expired or been revoked.';
  end if;
end $$;

create function public.preview_invitation(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); t record; l public.leagues; v_inv public.invitations;
begin
  select * into t from private.try_code(me, p_code);
  if t.error is not null then return jsonb_build_object('error', t.error); end if;
  v_inv := t.invitation;
  select * into l from public.leagues where id = v_inv.league_id;
  return jsonb_build_object('league_id', l.id, 'name', l.name, 'description', l.description, 'requires_approval', l.requires_approval,
    'owner', (select display_name from public.profiles where id = l.owner_id),
    'members', (select count(*) from public.league_members where league_id = l.id and status = 'active'),
    'my_status', (select status from public.league_members where league_id = l.id and user_id = me));
end $$;

create function public.join_league(p_code text) returns jsonb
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
  -- Someone who was removed or turned down always needs an administrator to let them back in.
  v_status := case when l.requires_approval or m.status in ('removed', 'rejected') then 'pending' else 'active' end;
  insert into public.league_members (league_id, user_id, role, status, joined_at)
  values (l.id, me, 'member', v_status, case when v_status = 'active' then now() end)
  on conflict (league_id, user_id) do update set role = 'member', status = excluded.status, requested_at = now(), joined_at = excluded.joined_at, ended_at = null;
  update public.invitations set uses = uses + 1 where id = v_inv.id;
  select display_name into v_name from public.profiles where id = me;
  if v_status = 'active' then
    perform private.activity(l.id, null, 'member_joined', me);
    perform private.notify_admins(l.id, v_name || ' joined ' || l.name, '', '/admin/members');
  else
    perform private.notify_admins(l.id, v_name || ' wants to join ' || l.name, 'Approve or decline the request.', '/admin/members');
  end if;
  return jsonb_build_object('league_id', l.id, 'status', v_status);
end $$;

create function private.end_membership(p_member uuid, p_status text, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.league_members;
begin
  update public.league_members set status = p_status, role = case when role = 'owner' then 'owner' else 'member' end, ended_at = now()
  where id = p_member returning * into m;
  -- Results stay. In a season that has not started the player simply drops out.
  delete from public.season_players sp using public.seasons s where sp.season_id = s.id and s.league_id = m.league_id and s.status = 'setup' and sp.user_id = m.user_id;
  delete from public.goals g using public.seasons s where g.season_id = s.id and s.league_id = m.league_id and s.status = 'setup' and g.user_id = m.user_id;
  delete from public.fixtures f using public.seasons s where f.season_id = s.id and s.league_id = m.league_id and s.status = 'setup';
  update public.season_players sp set status = 'withdrawn' from public.seasons s
    where sp.season_id = s.id and s.league_id = m.league_id and s.status = 'active' and sp.user_id = m.user_id;
  perform private.audit(m.league_id, p_actor, 'member_' || p_status, m.user_id);
end $$;

create function public.decide_membership(p_member uuid, p_accept boolean) returns void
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
    perform private.activity(m.league_id, null, 'member_joined', m.user_id);
    perform private.notify(m.user_id, m.league_id, 'You are in: ' || l.name, 'Your request to join was approved.', '/league');
  end if;
end $$;

create function public.leave_league(p_league uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); m public.league_members;
begin
  select * into m from public.league_members where league_id = p_league and user_id = me and status in ('active', 'pending');
  if m.id is null then raise exception 'You are not in this league.'; end if;
  if m.role = 'owner' then raise exception 'Transfer ownership before leaving.'; end if;
  perform private.end_membership(m.id, 'left', me);
end $$;

create function public.remove_member(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.league_members; me uuid;
begin
  select * into m from public.league_members where id = p_member;
  me := private.require_admin(m.league_id);
  if m.status <> 'active' then raise exception 'This player is not an active member.'; end if;
  if m.role = 'owner' then raise exception 'The owner cannot be removed.'; end if;
  if m.role = 'admin' and not private.is_owner(m.league_id) then raise exception 'Only the owner can remove an administrator.'; end if;
  if (select is_demo from public.leagues where id = m.league_id) then raise exception 'Demo players cannot be removed.'; end if;
  perform private.end_membership(m.id, 'removed', me);
end $$;

create function public.set_member_role(p_member uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.league_members;
begin
  select * into m from public.league_members where id = p_member;
  perform private.require_user();
  if m.id is null or not private.is_owner(m.league_id) then raise exception 'Only the league owner can change roles.' using errcode = '42501'; end if;
  if m.role = 'owner' or m.status <> 'active' or p_role is null or p_role not in ('admin', 'member') then raise exception 'That role change is not possible.'; end if;
  if exists (select 1 from public.profiles where id = m.user_id and is_demo) then raise exception 'Demo players cannot be administrators.'; end if;
  update public.league_members set role = p_role where id = m.id;
  perform private.audit(m.league_id, auth.uid(), 'role_changed', m.user_id, jsonb_build_object('role', p_role));
end $$;

create function public.transfer_ownership(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.league_members;
begin
  select * into m from public.league_members where id = p_member;
  perform private.require_user();
  if m.id is null or not private.is_owner(m.league_id) then raise exception 'Only the league owner can do that.' using errcode = '42501'; end if;
  if m.status <> 'active' or m.user_id = auth.uid() or (select is_demo from public.leagues where id = m.league_id) then raise exception 'Choose another active member.'; end if;
  update public.league_members set role = 'admin' where league_id = m.league_id and role = 'owner';
  update public.league_members set role = 'owner' where id = m.id;
  update public.leagues set owner_id = m.user_id where id = m.league_id;
  perform private.audit(m.league_id, auth.uid(), 'ownership_transferred', m.user_id);
  perform private.notify(m.user_id, m.league_id, 'You now own the league', '', '/admin');
end $$;

-- ───────────────────────────── Scoring and seasons ─────────────────────────────
create function public.set_scoring(p_league uuid, p_goal numeric, p_partial numeric, p_workouts numeric, p_nutrition numeric, p_checkin numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin(p_league); l public.leagues := private.require_open_league(p_league); v_id uuid;
begin
  if least(p_goal, p_partial, p_workouts, p_nutrition, p_checkin) < 0 or coalesce(p_goal + p_partial + p_workouts + p_nutrition + p_checkin, -1) < 0 then
    raise exception 'Enter a number for every category.'; end if;
  if p_partial > p_goal then raise exception 'Partial points cannot be higher than full points.'; end if;
  if p_goal + p_workouts + p_nutrition + p_checkin not between 1 and 100 then raise exception 'The total must be between 1 and 100 points.'; end if;
  insert into public.scoring_configs (league_id, goal_max, goal_partial, workouts_max, nutrition_max, checkin_max, created_by)
  values (l.id, p_goal, p_partial, p_workouts, p_nutrition, p_checkin, me) returning id into v_id;
  -- Only gameweeks that have not opened yet pick up the change.
  update public.gameweeks g set scoring_config_id = v_id from public.seasons s
  where s.id = g.season_id and s.league_id = l.id and s.status in ('setup', 'active') and g.status = 'scheduled' and g.starts_at > private.clock();
  perform private.audit(l.id, me, 'scoring_changed', null, jsonb_build_object('goal', p_goal, 'partial', p_partial, 'workouts', p_workouts, 'nutrition', p_nutrition, 'checkin', p_checkin));
end $$;

create function public.save_season(p_league uuid, p_season uuid, p_name text, p_weeks int, p_start_date date, p_start_time time,
  p_deadline_day int, p_deadline_time time, p_late_hours int, p_review_weeks int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin(p_league); l public.leagues := private.require_open_league(p_league); s public.seasons; v_id uuid;
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 50 then raise exception 'Give the season a name.'; end if;
  if p_weeks is null or p_weeks not between 2 and 52 then raise exception 'A season lasts 2 to 52 weeks.'; end if;
  if p_start_date is null or p_start_time is null or p_deadline_time is null then raise exception 'Fill in the dates and times.'; end if;
  if p_deadline_day is null or p_deadline_day not between 0 and 6 then raise exception 'Choose a deadline day.'; end if;
  if p_deadline_day = 0 and p_deadline_time <= p_start_time then raise exception 'The deadline must be after the gameweek starts.'; end if;
  if p_late_hours is null or p_late_hours not between 0 and 72 then raise exception 'The late window can be up to 72 hours.'; end if;
  if p_review_weeks is null or p_review_weeks not between 0 and 12 then raise exception 'The goal review period can be up to 12 weeks.'; end if;
  if p_season is null then
    if exists (select 1 from public.seasons where league_id = l.id and status in ('setup', 'active')) then raise exception 'Finish the current season first.'; end if;
    insert into public.seasons (league_id, number, name, weeks, start_date, start_time, deadline_day, deadline_time, late_hours, review_weeks, created_by)
    values (l.id, (select coalesce(max(number), 0) + 1 from public.seasons where league_id = l.id), btrim(p_name), p_weeks, p_start_date, p_start_time,
      p_deadline_day, p_deadline_time, p_late_hours, p_review_weeks, me) returning id into v_id;
    perform private.activity(l.id, v_id, 'season_created', null, jsonb_build_object('season', btrim(p_name)));
    for s in select * from public.seasons where id = v_id loop
      perform private.notify(user_id, l.id, 'Goals are open for ' || s.name, 'Set your season goal to enter.', '/goals')
      from public.league_members where league_id = l.id and status = 'active';
    end loop;
  else
    select * into s from public.seasons where id = p_season and league_id = l.id for update;
    if s.id is null or s.status not in ('setup', 'active') then raise exception 'This season can no longer be changed.'; end if;
    if s.status = 'active' and (p_weeks <> s.weeks or p_start_date <> s.start_date or p_start_time <> s.start_time) then
      raise exception 'Length and start date are fixed once a season is under way.';
    end if;
    if p_weeks <> s.weeks then delete from public.fixtures where season_id = s.id; end if;
    update public.seasons set name = btrim(p_name), weeks = p_weeks, start_date = p_start_date, start_time = p_start_time, deadline_day = p_deadline_day,
      deadline_time = p_deadline_time, late_hours = p_late_hours, review_weeks = p_review_weeks where id = s.id;
    v_id := s.id;
  end if;
  perform private.build_gameweeks(v_id);
  perform private.audit(l.id, me, case when p_season is null then 'season_created' else 'season_updated' end, null,
    jsonb_build_object('season', p_name, 'weeks', p_weeks, 'start', p_start_date, 'deadline_day', p_deadline_day, 'deadline_time', p_deadline_time, 'late_hours', p_late_hours));
  return v_id;
end $$;

create function private.admin_season(p_season uuid, p_status text) returns public.seasons
language plpgsql security definer set search_path = '' as $$
declare s public.seasons;
begin
  select * into s from public.seasons where id = p_season for update;
  perform private.require_admin(s.league_id);
  if s.status <> p_status then raise exception '%', case p_status when 'setup' then 'This season has already started.' else 'This season is not under way.' end; end if;
  return s;
end $$;

create function public.generate_fixtures(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.seasons := private.admin_season(p_season, 'setup');
begin
  perform private.build_fixtures(s.id);
  perform private.audit(s.league_id, auth.uid(), 'fixtures_generated');
end $$;

create function public.start_season(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.seasons := private.admin_season(p_season, 'setup');
begin
  if (select count(*) from public.season_players where season_id = s.id and status = 'active') < 2 then
    raise exception 'At least two players need to set a goal before the season can start.';
  end if;
  perform private.build_gameweeks(s.id);
  if (select deadline_at from public.gameweeks where season_id = s.id and number = 1) <= private.clock() then
    raise exception 'The first check-in deadline has already passed. Pick a later start date.';
  end if;
  -- Keep the fixtures people have already seen, unless the line-up changed since.
  if exists (select 1 from public.season_players sp where sp.season_id = s.id and not exists (
        select 1 from public.fixtures f where f.season_id = s.id and sp.user_id in (f.home_id, f.away_id)))
    or exists (select 1 from public.fixtures f where f.season_id = s.id and not exists (
        select 1 from public.season_players sp where sp.season_id = s.id and sp.user_id = f.home_id)) then
    perform private.build_fixtures(s.id);
  end if;
  update public.seasons set status = 'active', started_at = private.clock() where id = s.id;
  perform private.audit(s.league_id, auth.uid(), 'season_started', null, jsonb_build_object('season', s.name));
  perform private.activity(s.league_id, s.id, 'season_started', null, jsonb_build_object('season', s.name));
  perform private.process_season(s.id);
end $$;

create function public.end_season(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.seasons := private.admin_season(p_season, 'active');
begin
  perform private.audit(s.league_id, auth.uid(), 'season_ended', null, jsonb_build_object('season', s.name));
  perform private.complete_season(s.id);
end $$;

create function public.cancel_season(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.seasons := private.admin_season(p_season, 'setup');
begin
  perform private.audit(s.league_id, auth.uid(), 'season_cancelled', null, jsonb_build_object('season', s.name));
  delete from public.seasons where id = s.id; -- nothing has been played, so there is no history to keep
end $$;

create function public.archive_season(p_season uuid, p_archived boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.seasons;
begin
  select * into s from public.seasons where id = p_season;
  perform private.require_admin(s.league_id);
  if s.status not in ('completed', 'cancelled') then raise exception 'Only finished seasons can be archived.'; end if;
  update public.seasons set archived_at = case when p_archived then now() end where id = s.id;
  perform private.audit(s.league_id, auth.uid(), case when p_archived then 'season_archived' else 'season_unarchived' end, null, jsonb_build_object('season', s.name));
end $$;

create function public.create_cup(p_season uuid, p_name text, p_qualifiers int, p_start int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.seasons := private.admin_season(p_season, 'active'); v_id uuid;
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 50 then raise exception 'Give the cup a name.'; end if;
  if p_qualifiers < 2 then raise exception 'At least two players must qualify.'; end if;
  if exists (select 1 from public.cups where season_id = s.id and status <> 'cancelled') then raise exception 'This season already has a cup.'; end if;
  if not exists (select 1 from public.gameweeks where season_id = s.id and number = p_start and status = 'scheduled' and starts_at > private.clock()) then
    raise exception 'The cup must start in a gameweek that has not opened yet.';
  end if;
  v_id := private.build_cup(s.id, btrim(p_name), p_qualifiers, p_start);
  perform private.audit(s.league_id, auth.uid(), 'cup_created', null, jsonb_build_object('cup', p_name, 'start', p_start, 'qualifiers', p_qualifiers));
  perform private.activity(s.league_id, s.id, 'cup_drawn', null, jsonb_build_object('cup', btrim(p_name)));
  return v_id;
end $$;

create function public.cancel_cup(p_cup uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.cups; s public.seasons;
begin
  select * into c from public.cups where id = p_cup;
  s := private.admin_season(c.season_id, 'active');
  if c.status <> 'active' then raise exception 'This cup has finished.'; end if;
  update public.cups set status = 'cancelled' where id = c.id;
  perform private.audit(s.league_id, auth.uid(), 'cup_cancelled', null, jsonb_build_object('cup', c.name));
end $$;

-- ───────────────────────────── Goals ─────────────────────────────
-- Before the season: edits replace the goal. During the review period: a new version applies from the
-- next gameweek. After it: the same, but only once an administrator approves the request.
create function private.store_goal(p_user uuid, p_season uuid, p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  s public.seasons; v_league uuid; v_open int; v_from int; v_status text; v_weeks int; v_id uuid; v_old uuid;
  v_type text := p ->> 'goal_type'; v_cat text := p ->> 'category';
  sw numeric; tw numeric; r1 numeric; r2 numeric; m1 numeric; m2 numeric; v_change numeric; hf int; hp int; v_partial int; v_work int;
  v_metric text; v_kcal text; v_targets jsonb := '[]'; t jsonb;
begin
  select * into s from public.seasons where id = p_season for update;
  v_league := s.league_id;
  if s.status = 'setup' then
    v_from := 1; v_status := 'active';
  elsif s.status = 'active' then
    if not exists (select 1 from public.season_players where season_id = s.id and user_id = p_user and status = 'active') then
      raise exception 'This season has already started. You can enter the next one.';
    end if;
    -- The gameweek being played keeps the goal it started with.
    select coalesce(max(number), 0) into v_open from public.gameweeks where season_id = s.id and (status <> 'scheduled' or starts_at <= private.clock());
    v_from := v_open + 1;
    if v_from > s.weeks then raise exception 'It is too late to change goals this season.'; end if;
    if v_open = 0 or v_open <= s.review_weeks then v_status := 'active'; else v_status := 'pending'; end if;
    if char_length(btrim(coalesce(p ->> 'change_reason', ''))) < 3 then raise exception 'Say briefly why you are changing your goal.'; end if;
  else
    raise exception 'This season has finished.';
  end if;
  v_weeks := s.weeks - v_from + 1;

  if v_cat is null or v_cat not in ('cutting', 'bulking', 'maintenance') then raise exception 'Choose a fitness category.'; end if;
  if v_type is null or v_type not in ('weight_change', 'weight_range', 'metric', 'habit') then raise exception 'Choose how your goal is measured.'; end if;
  if v_type = 'weight_change' and v_cat = 'maintenance' then raise exception 'Maintenance goals use a weight range instead of a target.'; end if;
  if v_type = 'weight_range' and v_cat <> 'maintenance' then raise exception 'Weight ranges are for maintenance goals.'; end if;
  if char_length(btrim(coalesce(p ->> 'objective', ''))) not between 3 and 200 then raise exception 'Describe your objective in 3 to 200 characters.'; end if;
  if char_length(btrim(coalesce(p ->> 'nutrition_objective', ''))) not between 3 and 200 then raise exception 'Describe your nutrition objective in 3 to 200 characters.'; end if;
  v_kcal := substring(lower(replace(p ->> 'nutrition_objective', ',', '')) from '(\d+)\s*(?:kcal|cal)');
  if v_kcal is not null and v_kcal::numeric < 1200 then raise exception 'FFL does not support very low calorie targets. Choose a balanced nutrition habit instead.'; end if;
  v_work := private.read_number(p, 'weekly_workouts', 1, 10, 'Weekly workouts');
  if v_work is null then raise exception 'Choose your weekly workout target.'; end if;
  v_partial := coalesce(private.read_number(p, 'partial_pct', 25, 90, 'Partial achievement'), 50);

  sw := round(private.read_number(p, 'start_weight', 30, 350, 'Starting weight'), 1);
  if v_type = 'weight_change' then
    tw := round(private.read_number(p, 'target_weight', 30, 350, 'Target weight'), 1);
    if sw is null or tw is null then raise exception 'Enter your starting and target weight.'; end if;
    v_change := round((tw - sw) / sw * 100, 2);
    if (v_cat = 'cutting' and v_change >= 0) or (v_cat = 'bulking' and v_change <= 0) then
      raise exception '%', case v_cat when 'cutting' then 'A cutting target must be below your starting weight.' else 'A bulking target must be above your starting weight.' end;
    end if;
    if abs(v_change) / v_weeks > (case v_cat when 'cutting' then 1 else 0.5 end) then
      raise exception 'That pace is too fast to be healthy. Over % weeks, aim for % kg at most.', v_weeks,
        case v_cat when 'cutting' then ceil((sw - sw * v_weeks / 100) * 10) / 10 || ' kg or above, a loss of ' || trunc(sw * v_weeks / 100, 1)
          else trunc(sw + sw * v_weeks / 200, 1) || ' kg or below, a gain of ' || trunc(sw * v_weeks / 200, 1) end;
    end if;
    if abs(v_change) < 1 then raise exception 'Aim for a change of at least 1%% of your body weight.'; end if;
  elsif v_type = 'weight_range' then
    r1 := round(private.read_number(p, 'range_min', 30, 350, 'Lowest weight'), 1);
    r2 := round(private.read_number(p, 'range_max', 30, 350, 'Highest weight'), 1);
    if r1 is null or r2 is null or r2 <= r1 then raise exception 'Enter a lowest and highest weight for your range.'; end if;
    if (r2 - r1) / r1 > 0.05 then raise exception 'Keep the range within 5%% of your weight (% kg wide at most).', trunc(r1 * 0.05, 1); end if;
    if sw is not null and sw not between r1 * 0.97 and r2 * 1.03 then raise exception 'Your range should be close to your starting weight.'; end if;
    v_change := round((r2 - r1) / r1 * 100, 2);
  elsif v_type = 'metric' then
    v_metric := btrim(coalesce(p ->> 'metric_name', ''));
    if char_length(v_metric) not between 2 and 40 then raise exception 'Name what you are measuring.'; end if;
    if lower(regexp_replace(v_metric, '[^a-zA-Z]', '', 'g')) in ('weight', 'bodyweight', 'mass', 'bodymass') then raise exception 'Use a weight goal for body weight.'; end if;
    m1 := round(private.read_number(p, 'metric_start', 0, 999999, 'Starting value'), 2);
    m2 := round(private.read_number(p, 'metric_target', 0, 999999, 'Target value'), 2);
    if m1 is null or m2 is null or m1 = m2 then raise exception 'Enter a starting value and a different target.'; end if;
    v_change := case when m1 = 0 then null else least(greatest(round((m2 - m1) / m1 * 100, 2), -9999), 9999) end;
    if abs(v_change) < 1 then raise exception 'Aim for a change of at least 1%%.'; end if;
  else
    v_metric := btrim(coalesce(p ->> 'metric_name', ''));
    if char_length(v_metric) not between 2 and 40 then raise exception 'Name what you will count each week.'; end if;
    hf := private.read_number(p, 'habit_full', 1, 100, 'Weekly target');
    hp := private.read_number(p, 'habit_partial', 1, 100, 'Partial target');
    if hf is null or hp is null or hp >= hf then raise exception 'The partial target must be lower than the full target.'; end if;
  end if;
  if jsonb_typeof(p -> 'strength_targets') = 'array' then
    if jsonb_array_length(p -> 'strength_targets') > 5 then raise exception 'Add up to five strength targets.'; end if;
    for t in select * from jsonb_array_elements(p -> 'strength_targets') loop
      if char_length(btrim(coalesce(t ->> 'exercise', ''))) not between 2 and 40 then raise exception 'Give each strength target a name.'; end if;
      v_targets := v_targets || jsonb_build_object('exercise', btrim(t ->> 'exercise'), 'target_kg', coalesce(private.read_number(t, 'target_kg', 1, 600, 'Strength target'), 1));
    end loop;
  end if;

  if s.status = 'setup' then
    delete from public.goals where season_id = s.id and user_id = p_user;
  else
    if v_status = 'pending' then
      update public.goals set status = 'rejected', decided_at = private.clock() where season_id = s.id and user_id = p_user and status = 'pending';
    else
      update public.goals set status = 'superseded' where season_id = s.id and user_id = p_user and status = 'active' returning id into v_old;
    end if;
  end if;
  insert into public.goals (season_id, user_id, version, status, effective_from, category, goal_type, objective, weekly_workouts, nutrition_objective,
    metric_name, metric_unit, habit_full, habit_partial, partial_pct, change_pct, strength_targets, change_reason, created_at)
  values (s.id, p_user, (select coalesce(max(version), 0) + 1 from public.goals where season_id = s.id and user_id = p_user), v_status, v_from, v_cat, v_type,
    btrim(p ->> 'objective'), v_work, btrim(p ->> 'nutrition_objective'), v_metric, left(btrim(coalesce(p ->> 'metric_unit', '')), 12), hf, hp, v_partial,
    v_change, v_targets, nullif(btrim(coalesce(p ->> 'change_reason', '')), ''), private.clock()) returning id into v_id;
  insert into public.goal_private (goal_id, user_id, start_weight, target_weight, range_min, range_max, metric_start, metric_target)
  values (v_id, p_user, sw, tw, r1, r2, m1, m2);

  if s.status = 'setup' then
    insert into public.season_players (season_id, user_id, category, joined_at) values (s.id, p_user, v_cat, private.clock())
    on conflict (season_id, user_id) do update set category = excluded.category;
  elsif v_status = 'active' then
    update public.season_players set category = v_cat where season_id = s.id and user_id = p_user;
  else
    perform private.notify_admins(v_league, (select display_name from public.profiles where id = p_user) || ' asked to change their goal', p ->> 'change_reason', '/admin/members');
  end if;
  perform private.audit(v_league, p_user, case when s.status = 'setup' then 'goal_set' when v_status = 'pending' then 'goal_change_requested' else 'goal_changed' end,
    p_user, jsonb_build_object('category', v_cat, 'type', v_type, 'from_gameweek', v_from, 'change_pct', v_change, 'reason', p ->> 'change_reason'));
  return v_status;
end $$;

create function public.save_goal(p_season uuid, p_goal jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); v_league uuid := private.season_league(p_season);
begin
  if v_league is null or not private.is_member(v_league) then raise exception 'Join the league first.' using errcode = '42501'; end if;
  perform private.require_open_league(v_league);
  if (select is_demo from public.leagues where id = v_league) then raise exception 'The demo league is for looking around. Create your own league to play.'; end if;
  return private.store_goal(me, p_season, p_goal);
end $$;

create function public.withdraw_goal_request(p_goal uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.goals set status = 'rejected', decided_at = private.clock(), decided_by = auth.uid() where id = p_goal and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'There is no request to withdraw.'; end if;
end $$;

create function public.leave_season(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); s public.seasons;
begin
  select * into s from public.seasons where id = p_season for update;
  if s.status <> 'setup' then raise exception 'The season has already started.'; end if;
  delete from public.season_players where season_id = s.id and user_id = me;
  if not found then raise exception 'You have not entered this season.'; end if;
  delete from public.goals where season_id = s.id and user_id = me;
  delete from public.fixtures where season_id = s.id;
end $$;

create function public.decide_goal(p_goal uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.goals; s public.seasons; me uuid; v_next int;
begin
  select * into g from public.goals where id = p_goal for update;
  select * into s from public.seasons where id = g.season_id;
  me := private.require_admin(s.league_id);
  if g.status <> 'pending' or s.status <> 'active' then raise exception 'This request has already been dealt with.'; end if;
  if g.user_id = me and private.other_admins(s.league_id, me) then raise exception 'Another administrator has to decide on your own goal.'; end if;
  if p_approve then
    select coalesce(max(number), 0) + 1 into v_next from public.gameweeks where season_id = s.id and (status <> 'scheduled' or starts_at <= private.clock());
    if v_next > s.weeks then raise exception 'There are no gameweeks left for a new goal.'; end if;
    update public.goals set status = 'superseded' where season_id = g.season_id and user_id = g.user_id and status = 'active';
    update public.goals set status = 'active', effective_from = v_next, decided_by = me, decided_at = private.clock() where id = g.id;
    update public.season_players set category = g.category where season_id = g.season_id and user_id = g.user_id;
  else
    update public.goals set status = 'rejected', decided_by = me, decided_at = private.clock() where id = g.id;
  end if;
  perform private.audit(s.league_id, me, case when p_approve then 'goal_change_approved' else 'goal_change_rejected' end, g.user_id, jsonb_build_object('reason', g.change_reason));
  perform private.notify(g.user_id, s.league_id, case when p_approve then 'Goal change approved' else 'Goal change declined' end,
    case when p_approve then 'It counts from gameweek ' || v_next || '.' else 'Your current goal stays in place.' end, '/goals');
end $$;

-- ───────────────────────────── Check-ins ─────────────────────────────
create function private.other_admins(p_league uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.league_members where league_id = p_league and status = 'active' and role in ('owner', 'admin') and user_id <> p_user)
$$;

create function public.submit_checkin(p_gameweek uuid, p_payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); gw public.gameweeks; s public.seasons; c public.checkins; v_late boolean; v_id uuid;
begin
  select season_id into gw.season_id from public.gameweeks where id = p_gameweek;
  select * into s from public.seasons where id = gw.season_id;
  if s.id is null or not private.is_member(s.league_id) then raise exception 'Gameweek not found.'; end if;
  perform private.process_season(s.id);
  select * into gw from public.gameweeks where id = p_gameweek for update;
  if s.status <> 'active' then raise exception 'This season is not under way.'; end if;
  if not exists (select 1 from public.season_players where season_id = s.id and user_id = me and status = 'active') then raise exception 'You are not playing in this season.'; end if;
  if gw.starts_at > private.clock() then raise exception 'This gameweek has not opened yet.'; end if;
  if gw.status not in ('open', 'closed') then raise exception 'This gameweek is finished.'; end if;
  select * into c from public.checkins where gameweek_id = gw.id and user_id = me;
  if c.status = 'approved' then raise exception 'This check-in has been approved. Ask an administrator to reopen it.'; end if;
  v_late := private.clock() > gw.deadline_at;
  if c.status = 'reopened' and c.reopen_until > private.clock() then
    v_late := c.is_late; -- a reopened check-in keeps its original timing
  elsif v_late and c.id is not null then
    raise exception 'The deadline has passed. Ask an administrator to reopen your check-in.';
  elsif private.clock() > gw.closes_at then
    raise exception 'The deadline for this gameweek has passed.';
  end if;
  v_id := private.store_checkin(me, gw.id, p_payload, v_late);
  perform private.finalise_gameweek(gw.id, null);
  return v_id;
end $$;

create function public.request_reopen(p_checkin uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.checkins; gw public.gameweeks; v_league uuid;
begin
  select * into c from public.checkins where id = p_checkin and user_id = auth.uid() for update;
  if c.id is null then raise exception 'Check-in not found.'; end if;
  select * into gw from public.gameweeks where id = c.gameweek_id;
  if gw.status not in ('open', 'closed') then raise exception 'Results for this gameweek are confirmed. Ask an administrator for a correction.'; end if;
  if c.status = 'reopened' then raise exception 'This check-in is already open for changes.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then raise exception 'Say briefly what needs changing.'; end if;
  update public.checkins set reopen_requested_at = private.clock(), reopen_reason = btrim(p_reason) where id = c.id;
  v_league := private.season_league(c.season_id);
  perform private.notify_admins(v_league, (select display_name from public.profiles where id = c.user_id) || ' asked to change a check-in', btrim(p_reason), '/admin');
end $$;

create function private.admin_checkin(p_checkin uuid) returns public.checkins
language plpgsql security definer set search_path = '' as $$
declare c public.checkins; v_league uuid; me uuid;
begin
  select * into c from public.checkins where id = p_checkin for update;
  v_league := private.season_league(c.season_id);
  me := private.require_admin(v_league);
  if (select status from public.seasons where id = c.season_id) <> 'active' then raise exception 'This season has finished, so its results are final.'; end if;
  if c.user_id = me and private.other_admins(v_league, me) then raise exception 'Another administrator has to review your own check-in.'; end if;
  return c;
end $$;

create function public.approve_checkin(p_checkin uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.checkins := private.admin_checkin(p_checkin); v_league uuid := private.season_league(c.season_id);
begin
  if c.status = 'approved' then
    if c.reopen_requested_at is null then raise exception 'This check-in is already approved.'; end if;
    update public.checkins set reopen_requested_at = null, reopen_reason = null where id = c.id; -- declines the change request
    return;
  end if;
  if c.status = 'reopened' and c.reopen_until > private.clock() then raise exception 'The player is still changing this check-in.'; end if;
  perform private.write_score(c.id, auth.uid());
  perform private.audit(v_league, auth.uid(), 'checkin_approved', c.user_id, jsonb_build_object('points', c.provisional -> 'total',
    'gameweek', (select number from public.gameweeks where id = c.gameweek_id), 'own', c.user_id = auth.uid()));
  perform private.finalise_gameweek(c.gameweek_id, auth.uid());
end $$;

create function public.approve_all(p_gameweek uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare gw public.gameweeks; v_league uuid; me uuid; r record; n int := 0;
begin
  select * into gw from public.gameweeks where id = p_gameweek;
  v_league := private.season_league(gw.season_id);
  me := private.require_admin(v_league);
  for r in select id from public.checkins where gameweek_id = gw.id and status = 'submitted' and reopen_requested_at is null
      and (user_id <> me or not private.other_admins(v_league, me)) loop
    perform public.approve_checkin(r.id); n := n + 1;
  end loop;
  return n;
end $$;

create function public.reopen_checkin(p_checkin uuid, p_hours int, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.checkins := private.admin_checkin(p_checkin); gw public.gameweeks; v_league uuid := private.season_league(c.season_id);
begin
  select * into gw from public.gameweeks where id = c.gameweek_id;
  if gw.status not in ('open', 'closed') then raise exception 'These results are confirmed. Use a correction instead.'; end if;
  if p_hours is null or p_hours not between 1 and 168 then raise exception 'Reopen for 1 to 168 hours.'; end if;
  delete from public.scores where checkin_id = c.id;
  update public.checkins set status = 'reopened', reopen_until = private.clock() + make_interval(hours => p_hours), reopen_requested_at = null,
    reopen_reason = nullif(btrim(coalesce(p_reason, '')), '') where id = c.id;
  perform private.revise(c.id, 'reopened', auth.uid(), p_reason);
  perform private.audit(v_league, auth.uid(), 'checkin_reopened', c.user_id, jsonb_build_object('gameweek', gw.number, 'hours', p_hours, 'reason', p_reason));
  perform private.notify(c.user_id, v_league, 'Your check-in was reopened', 'You have ' || p_hours || ' hours to update gameweek ' || gw.number || '.', '/check-in');
end $$;

create function public.correct_checkin(p_checkin uuid, p_workouts int, p_nutrition text, p_goal_result text, p_on_time boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.checkins := private.admin_checkin(p_checkin); n public.checkins; gw public.gameweeks; v_league uuid := private.season_league(c.season_id);
begin
  select * into gw from public.gameweeks where id = c.gameweek_id;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then raise exception 'Give a reason for the correction.'; end if;
  if p_workouts is null or p_workouts not between 0 and 21 then raise exception 'Workouts must be between 0 and 21.'; end if;
  if p_nutrition is null or p_nutrition not in ('full', 'partial', 'none') or p_goal_result is null or p_goal_result not in ('full', 'partial', 'none') or p_on_time is null then
    raise exception 'Choose a result for each category.'; end if;
  update public.checkins set workouts_done = p_workouts, nutrition = p_nutrition, goal_result = p_goal_result, is_late = not p_on_time,
    goal_overridden = goal_overridden or p_goal_result <> c.goal_result, version = version + 1 where id = c.id;
  perform private.write_score(c.id, auth.uid());
  perform private.revise(c.id, 'corrected', auth.uid(), btrim(p_reason));
  select * into n from public.checkins where id = c.id;
  perform private.audit(v_league, auth.uid(), 'checkin_corrected', c.user_id, jsonb_build_object('gameweek', gw.number, 'from', c.provisional -> 'total', 'to', n.provisional -> 'total', 'reason', btrim(p_reason)));
  perform private.notify(c.user_id, v_league, 'Your gameweek ' || gw.number || ' score was corrected', btrim(p_reason), '/check-in/history');
  if gw.status = 'confirmed' then perform private.recompute_gameweek(gw.id);
  else perform private.finalise_gameweek(gw.id, auth.uid()); end if;
end $$;

create function public.add_photo(p_checkin uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  if not exists (select 1 from public.checkins where id = p_checkin and user_id = me) then raise exception 'Check-in not found.'; end if;
  if p_path is null or p_path not like me || '/%' or p_path like '%..%' then raise exception 'Invalid photo.'; end if;
  if (select count(*) from public.checkin_photos where checkin_id = p_checkin) >= 4 then raise exception 'Add up to four photos per check-in.'; end if;
  insert into public.checkin_photos (checkin_id, user_id, path) values (p_checkin, me, p_path);
end $$;

create function public.delete_photo(p_photo uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.checkin_photos where id = p_photo and user_id = auth.uid();
  if not found then raise exception 'Photo not found.'; end if;
end $$;

-- ───────────────────────────── Reading ─────────────────────────────
-- Returns the database time, so pages and rules always agree on what is late.
create function public.sync_league(p_league uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_member(p_league) then
    perform private.process_season(id) from public.seasons where league_id = p_league and status = 'active';
  end if;
  return private.clock();
end $$;

-- Both tables in one result, with last week's positions for the movement arrows and recent form.
create function public.get_standings(p_season uuid) returns table (user_id uuid, category text, player_status text,
  fitness_points numeric, completed int, perfect int, played int, won int, drawn int, lost int, points_for numeric, points_against numeric,
  points_difference numeric, league_points int, h2h_record int, overall_position int, h2h_position int,
  previous_overall int, previous_h2h int, last_points numeric, points_form numeric[], result_form text[])
language plpgsql stable security definer set search_path = '' as $$
declare v_last int;
begin
  if not private.is_member(private.season_league(p_season)) then raise exception 'You are not in this league.' using errcode = '42501'; end if;
  select max(number) into v_last from public.gameweeks where season_id = p_season and status = 'confirmed';
  return query
  select t.user_id, sp.category, sp.status, t.fitness_points, t.completed, t.perfect, t.played, t.won, t.drawn, t.lost, t.points_for, t.points_against,
    t.points_difference, t.league_points, t.h2h_record, t.overall_position, t.h2h_position,
    case when v_last > 1 then b.overall_position end, case when v_last > 1 then b.h2h_position end,
    (select s.total from public.scores s join public.gameweeks g on g.id = s.gameweek_id where g.season_id = p_season and g.number = v_last and s.user_id = t.user_id),
    (select array_agg(x.total order by x.number) from (select s.total, g.number from public.scores s join public.gameweeks g on g.id = s.gameweek_id
      where g.season_id = p_season and g.status = 'confirmed' and s.user_id = t.user_id order by g.number desc limit 5) x),
    (select array_agg(x.res order by x.number) from (select g.number, case when r.outcome = 'bye' then 'B' when r.outcome = 'draw' then 'D'
        when (r.outcome = 'home') = (f.home_id = t.user_id) then 'W' else 'L' end as res
      from public.fixture_results r join public.fixtures f on f.id = r.fixture_id join public.gameweeks g on g.id = r.gameweek_id
      where r.season_id = p_season and g.status = 'confirmed' and t.user_id in (f.home_id, f.away_id) order by g.number desc limit 5) x)
  from private.league_table(p_season) t
  join public.season_players sp on sp.season_id = p_season and sp.user_id = t.user_id
  left join private.league_table(p_season, v_last - 1) b on b.user_id = t.user_id
  order by t.overall_position, t.fitness_points desc;
end $$;

-- Everything physical about a player, with each part left out unless their privacy settings allow it.
create function public.player_progress(p_user uuid, p_season uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w boolean; m boolean; f boolean; st boolean; g public.goals; gp public.goal_private;
begin
  if p_user is distinct from auth.uid() and not private.shares_league(p_user) then raise exception 'Player not found.'; end if;
  w := private.can_view(p_user, 'weight'); m := private.can_view(p_user, 'measurements');
  f := private.can_view(p_user, 'photos'); st := private.can_view(p_user, 'stats');
  if p_season is not null then
    select * into g from public.goals where season_id = p_season and user_id = p_user and status = 'active' limit 1;
    select * into gp from public.goal_private where goal_id = g.id;
  end if;
  return jsonb_build_object(
    'can', jsonb_build_object('weight', w, 'measurements', m, 'photos', f, 'stats', st),
    'goal', case when st and g.id is not null then jsonb_build_object('objective', g.objective, 'goal_type', g.goal_type, 'category', g.category,
      'weekly_workouts', g.weekly_workouts, 'nutrition_objective', g.nutrition_objective, 'metric_name', g.metric_name, 'metric_unit', g.metric_unit,
      'habit_full', g.habit_full, 'strength_targets', g.strength_targets) end,
    'weight_goal', case when w and gp.goal_id is not null then jsonb_build_object('start', gp.start_weight, 'target', gp.target_weight, 'min', gp.range_min, 'max', gp.range_max) end,
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object('season_id', c.season_id, 'season', s.name, 'gameweek', gw.number, 'date', gw.deadline_at,
        'weight', case when w then p.weight_kg end, 'measurements', case when m then p.measurements end,
        'metric', case when st then p.metric_value end, 'workouts_done', case when st then c.workouts_done end, 'workouts_planned', case when st then c.workouts_planned end,
        'goal_progress', case when st then c.goal_progress_pct end) order by gw.deadline_at), '[]')
      from public.checkins c join public.gameweeks gw on gw.id = c.gameweek_id join public.seasons s on s.id = c.season_id
      left join public.checkin_private p on p.checkin_id = c.id
      where c.user_id = p_user and (p_season is null or c.season_id = p_season)
        and (p_user = auth.uid() or private.is_member(s.league_id)) and (w or m or st)),
    'strength', case when st then (select coalesce(jsonb_agg(jsonb_build_object('exercise', l.exercise, 'weight_kg', l.weight_kg, 'reps', l.reps, 'gameweek', gw.number,
        'date', gw.deadline_at) order by gw.deadline_at), '[]')
      from public.strength_logs l join public.checkins c on c.id = l.checkin_id join public.gameweeks gw on gw.id = c.gameweek_id join public.seasons s on s.id = c.season_id
      where l.user_id = p_user and (p_season is null or c.season_id = p_season) and (p_user = auth.uid() or private.is_member(s.league_id))) end,
    'photos', case when f then (select coalesce(jsonb_agg(jsonb_build_object('id', ph.id, 'date', ph.created_at) order by ph.created_at desc), '[]')
      from public.checkin_photos ph where ph.user_id = p_user) end);
end $$;

-- Which photo file an id points to, only for people allowed to see it.
create function public.photo_path(p_photo uuid) returns text
language sql stable security definer set search_path = '' as $$
  select path from public.checkin_photos where id = p_photo and private.can_view(user_id, 'photos')
$$;

-- A friendly contest between the three categories, on average points so numbers do not matter.
create function public.category_battle(p_season uuid) returns table (category text, players int, average numeric, weeks_won int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(private.season_league(p_season)) then raise exception 'You are not in this league.' using errcode = '42501'; end if;
  return query
  with per as (
    select coalesce(go.category, sp.category) as cat, s.gameweek_id as gw, avg(s.total) as av
    from public.scores s join public.gameweeks g on g.id = s.gameweek_id and g.status = 'confirmed'
    join public.season_players sp on sp.season_id = s.season_id and sp.user_id = s.user_id
    left join public.checkins c on c.id = s.checkin_id left join public.goals go on go.id = c.goal_id
    where s.season_id = p_season group by 1, 2
  ), ranked as (select per.*, rank() over (partition by gw order by av desc) rk from per)
  select r.cat, (select count(*)::int from public.season_players x where x.season_id = p_season and x.category = r.cat),
    round(avg(r.av), 1), count(*) filter (where r.rk = 1)::int
  from ranked r group by r.cat order by 3 desc;
end $$;
