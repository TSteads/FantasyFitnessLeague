-- Row level security. Clients may read what these policies allow and can write nothing directly.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
alter table private.join_attempts enable row level security;

create policy read on public.profiles for select to authenticated using (id = (select auth.uid()) or private.shares_league(id));
create policy read on public.privacy_settings for select to authenticated using (user_id = (select auth.uid()));
create policy read on public.leagues for select to authenticated using (private.is_member(id)
  or exists (select 1 from public.league_members m where m.league_id = leagues.id and m.user_id = (select auth.uid()) and m.status = 'pending'));
create policy read on public.league_members for select to authenticated using (user_id = (select auth.uid())
  or private.is_admin(league_id) or (status in ('active', 'left', 'removed') and private.is_member(league_id)));
create policy read on public.invitations for select to authenticated using (private.is_admin(league_id));
create policy read on public.scoring_configs for select to authenticated using (private.is_member(league_id));
create policy read on public.seasons for select to authenticated using (private.is_member(league_id));
create policy read on public.gameweeks for select to authenticated using (private.is_member(private.season_league(season_id)));
create policy read on public.season_players for select to authenticated using (private.is_member(private.season_league(season_id)));

-- Goals and submissions: the player and their administrators. Body numbers: the player alone.
create policy read on public.goals for select to authenticated using (user_id = (select auth.uid()) or private.is_admin(private.season_league(season_id)));
create policy read on public.checkins for select to authenticated using (user_id = (select auth.uid()) or private.is_admin(private.season_league(season_id)));
create policy read on public.checkin_revisions for select to authenticated using (exists (select 1 from public.checkins c where c.id = checkin_id));
create policy read on public.goal_private for select to authenticated using (user_id = (select auth.uid()));
create policy read on public.checkin_private for select to authenticated using (user_id = (select auth.uid()));
create policy read on public.checkin_revision_private for select to authenticated using (user_id = (select auth.uid()));
create policy read on public.strength_logs for select to authenticated using (user_id = (select auth.uid()));
create policy read on public.checkin_photos for select to authenticated using (user_id = (select auth.uid()));

-- Nobody sees a rival's points until the gameweek is confirmed.
create policy read on public.scores for select to authenticated using (user_id = (select auth.uid())
  or private.is_admin(private.season_league(season_id))
  or (private.is_member(private.season_league(season_id)) and exists (select 1 from public.gameweeks g where g.id = gameweek_id and g.status = 'confirmed')));
create policy read on public.fixtures for select to authenticated using (private.is_member(private.season_league(season_id)));
create policy read on public.fixture_results for select to authenticated using (private.is_member(private.season_league(season_id)));
create policy read on public.season_standings for select to authenticated using (private.is_member(private.season_league(season_id)));
create policy read on public.cups for select to authenticated using (private.is_member(private.season_league(season_id)));
create policy read on public.cup_entries for select to authenticated using (exists (select 1 from public.cups c where c.id = cup_id));
create policy read on public.cup_ties for select to authenticated using (exists (select 1 from public.cups c where c.id = cup_id));
create policy read on public.achievements for select to authenticated using (true);
create policy read on public.player_achievements for select to authenticated using (user_id = (select auth.uid()) or private.is_member(league_id));
create policy read on public.awards for select to authenticated using (user_id = (select auth.uid()) or private.is_member(league_id));
create policy read on public.audit_logs for select to authenticated using (private.is_admin(league_id));
create policy read on public.activity_events for select to authenticated using (private.is_member(league_id));
create policy read on public.notifications for select to authenticated using (user_id = (select auth.uid()));

-- Functions: nothing is callable unless listed here.
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;

grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.is_admin(uuid), private.is_owner(uuid), private.season_league(uuid),
  private.shares_league(uuid), private.can_view(uuid, text) to authenticated;

do $$
declare f text;
begin
  foreach f in array array['update_profile', 'set_avatar', 'update_privacy', 'erase_body_data', 'delete_my_account', 'mark_notifications_read',
    'create_league', 'update_league', 'archive_league', 'create_invitation', 'revoke_invitation', 'preview_invitation', 'join_league', 'decide_membership',
    'leave_league', 'remove_member', 'set_member_role', 'transfer_ownership', 'set_scoring', 'save_season', 'generate_fixtures', 'start_season',
    'end_season', 'cancel_season', 'archive_season', 'create_cup', 'cancel_cup', 'save_goal', 'withdraw_goal_request', 'leave_season', 'decide_goal',
    'submit_checkin', 'request_reopen', 'approve_checkin', 'approve_all', 'reopen_checkin', 'correct_checkin', 'add_photo', 'delete_photo',
    'sync_league', 'get_standings', 'player_progress', 'photo_path', 'category_battle'] loop
    execute (select format('grant execute on function %s to authenticated', p.oid::regprocedure)
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f);
  end loop;
end $$;

-- ───────────────────────────── Storage ─────────────────────────────
-- Both buckets are private. Files sit in a folder named after their owner.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('progress-photos', 'progress-photos', false, 6291456, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy ffl_upload_own on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars', 'progress-photos') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy ffl_delete_own on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'progress-photos') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy ffl_read_own on storage.objects for select to authenticated
  using (bucket_id in ('avatars', 'progress-photos') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy ffl_read_avatars on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and exists (select 1 from public.profiles p where p.avatar_path = name));
create function private.can_view_photo(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.checkin_photos where path = p_path and private.can_view(user_id, 'photos'))
$$;
revoke execute on function private.can_view_photo(text) from public;
grant execute on function private.can_view_photo(text) to authenticated;
create policy ffl_read_shared_photos on storage.objects for select to authenticated
  using (bucket_id = 'progress-photos' and private.can_view_photo(name));

-- ───────────────────────────── Schedule ─────────────────────────────
-- Gameweeks also advance whenever a member opens the app, so this only covers quiet periods.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ffl-gameweeks', '*/5 * * * *', 'select private.process_due()');
  end if;
exception when others then
  raise notice 'pg_cron is unavailable (%). Gameweeks will advance when members open the app.', sqlerrm;
end $$;
