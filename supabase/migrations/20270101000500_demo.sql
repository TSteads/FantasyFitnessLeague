-- Demonstration data. Each user can have one private sandbox league filled with fictional players.
-- Demo players have no login, can never join a real league, and real users can never join a demo league.
-- Results are produced by replaying the real engine, so every table, award and badge is consistent.

insert into public.profiles (id, username, display_name, bio, is_demo) values
  ('de300000-0000-4000-8000-000000000001', 'maya_lifts', 'Maya Okafor', 'Half marathon in May. Pray for my knees.', true),
  ('de300000-0000-4000-8000-000000000002', 'big_tom', 'Tom Brannigan', 'Down two belt holes and counting.', true),
  ('de300000-0000-4000-8000-000000000003', 'leo_casts', 'Leo Castellanos', 'Eating for two. Both of them are me.', true),
  ('de300000-0000-4000-8000-000000000004', 'priya_squats', 'Priya Nair', 'Never skipped leg day.', true),
  ('de300000-0000-4000-8000-000000000005', 'jonas_l', 'Jonas Lindqvist', 'Steady wins the league.', true),
  ('de300000-0000-4000-8000-000000000006', 'hana_runs', 'Hana Sato', 'Up before the sun.', true)
on conflict (id) do nothing;

create function private.demo_roll(p_user uuid, p_salt text) returns numeric
language sql immutable set search_path = '' as $$
  select (abs(pg_catalog.hashtext(p_user::text || p_salt)::bigint) % 1000) / 1000.0
$$;

create function private.demo_goal(p_index int, p_season int) returns jsonb
language sql immutable set search_path = '' as $$
  select (case p_index
    when 1 then jsonb_build_object('category', 'cutting', 'goal_type', 'weight_change', 'start_weight', case p_season when 1 then 84.6 else 82 end, 'target_weight', case p_season when 1 then 81.8 else 76.5 end,
      'objective', 'Get race-ready for the spring half marathon', 'weekly_workouts', 4, 'nutrition_objective', 'Protein with every meal, two takeaways a month at most')
    when 2 then jsonb_build_object('category', 'cutting', 'goal_type', 'weight_change', 'start_weight', case p_season when 1 then 109.2 else 104.5 end, 'target_weight', case p_season when 1 then 103.8 else 96 end,
      'objective', 'Drop under 100 kg and keep up with the kids', 'weekly_workouts', 3, 'nutrition_objective', 'Cook at home five nights a week')
    when 3 then jsonb_build_object('category', 'bulking', 'goal_type', 'weight_change', 'start_weight', case p_season when 1 then 69.4 else 71 end, 'target_weight', case p_season when 1 then 71.2 else 74.2 end,
      'objective', 'Put on lean size without losing my sprint', 'weekly_workouts', 5, 'nutrition_objective', 'Four proper meals every day')
    when 4 then jsonb_build_object('category', 'bulking', 'goal_type', 'metric', 'metric_name', 'Back squat', 'metric_unit', 'kg', 'metric_start', case p_season when 1 then 72.5 else 80 end, 'metric_target', case p_season when 1 then 80 else 95 end,
      'start_weight', 61.5, 'objective', 'Squat one and a half times body weight', 'weekly_workouts', 4, 'nutrition_objective', 'Hit my protein target on six days')
    when 5 then jsonb_build_object('category', 'maintenance', 'goal_type', 'weight_range', 'start_weight', 78.8, 'range_min', 77.5, 'range_max', 80.0,
      'objective', 'Hold my weight while building to ten pull-ups', 'weekly_workouts', 3, 'nutrition_objective', 'Five portions of fruit and veg a day')
    else jsonb_build_object('category', 'maintenance', 'goal_type', 'habit', 'metric_name', 'Kilometres run', 'habit_full', case p_season when 1 then 18 else 24 end, 'habit_partial', case p_season when 1 then 10 else 14 end,
      'start_weight', 57.2, 'objective', 'Build a solid running base', 'weekly_workouts', 5, 'nutrition_objective', 'Proper breakfast before every run')
  end) || jsonb_build_object('strength_targets', case p_index
    when 3 then '[{"exercise": "Bench press", "target_kg": 85}]'::jsonb when 4 then '[{"exercise": "Deadlift", "target_kg": 120}]'::jsonb else '[]'::jsonb end)
$$;

create function private.demo_submit(p_index int, p_user uuid, p_season public.seasons, p_gw public.gameweeks) returns void
language plpgsql security definer set search_path = '' as $$
declare g jsonb := private.demo_goal(p_index, p_season.number); v jsonb; r numeric; done numeric := 0; i int; planned int; k text; quality numeric;
begin
  quality := (array[0.66, 0.50, 0.58, 0.72, 0.62, 0.55])[p_index] + case when p_season.number = 1 then -0.06 else 0 end;
  -- Progress builds up week by week, with good weeks, slow weeks and the odd step back.
  for i in 1 .. p_gw.number loop
    r := private.demo_roll(p_user, p_season.number || 'g' || i);
    done := done + case when r < quality then 1.15 when r < quality + 0.25 then 0.6 else -0.1 end;
  end loop;
  done := least(done / p_season.weeks, 1.02);
  planned := (g ->> 'weekly_workouts')::int;
  k := p_season.number || 'w' || p_gw.number;
  r := private.demo_roll(p_user, k || 'a');
  v := jsonb_build_object('workouts_done', greatest(planned - case when r < quality - 0.1 then 0 when r < quality + 0.25 then 1 else 2 end, 0));
  r := private.demo_roll(p_user, k || 'n');
  v := v || jsonb_build_object('nutrition', case when r < quality - 0.1 then 'full' when r < quality + 0.3 then 'partial' else 'none' end);
  r := private.demo_roll(p_user, k || 'm');
  v := v || case g ->> 'goal_type'
    when 'weight_change' then jsonb_build_object('weight_kg', round((g ->> 'start_weight')::numeric + ((g ->> 'target_weight')::numeric - (g ->> 'start_weight')::numeric) * done + (r - 0.5) * 0.4, 1),
      'measurements', jsonb_build_object('waist', round((array[84, 108, 79, 70, 82, 68])[p_index] + case g ->> 'category' when 'cutting' then -6 else 1 end * done, 1)))
    when 'weight_range' then jsonb_build_object('weight_kg', round(78.9 + (r - 0.5) * 3.4, 1))
    when 'metric' then jsonb_build_object('metric_value', round(((g ->> 'metric_start')::numeric + ((g ->> 'metric_target')::numeric - (g ->> 'metric_start')::numeric) * done) / 2.5) * 2.5)
    else jsonb_build_object('habit_count', round((g ->> 'habit_full')::numeric * (0.45 + 0.85 * case when r < quality then 0.65 + r / 3 else r * 0.7 end))) end;
  v := v || jsonb_build_object('strength', case p_index
    when 3 then jsonb_build_array(jsonb_build_object('exercise', 'Bench press', 'weight_kg', round((72.5 + case p_season.number when 2 then 5 else 0 end + 7.5 * done) / 2.5) * 2.5, 'reps', 5))
    when 4 then jsonb_build_array(jsonb_build_object('exercise', 'Back squat', 'weight_kg', coalesce((v ->> 'metric_value')::numeric, 80), 'reps', 3),
      jsonb_build_object('exercise', 'Deadlift', 'weight_kg', round((95 + 10 * p_season.number + 12 * done) / 2.5) * 2.5, 'reps', 3))
    when 1 then jsonb_build_array(jsonb_build_object('exercise', 'Goblet squat', 'weight_kg', round(18 + 8 * done), 'reps', 10))
    when 5 then jsonb_build_array(jsonb_build_object('exercise', 'Weighted pull-up', 'weight_kg', round(5 + 6 * done), 'reps', 5))
    else '[]'::jsonb end);
  perform private.store_checkin(p_user, p_gw.id, v, false);
end $$;

create function private.demo_season(p_league uuid, p_name text, p_weeks int, p_start date, p_play int, p_cup int) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.seasons; gw public.gameweeks; ids uuid[]; i int; c record;
begin
  perform set_config('ffl.now', ((p_start - 4) + time '18:00')::timestamptz::text, true);
  insert into public.seasons (league_id, number, name, weeks, start_date) values
    (p_league, (select count(*) + 1 from public.seasons where league_id = p_league), p_name, p_weeks, p_start) returning * into s;
  perform private.activity(p_league, s.id, 'season_created', null, jsonb_build_object('season', p_name));
  perform private.build_gameweeks(s.id);
  select array_agg(id order by id) into ids from public.profiles where is_demo;
  for i in 1 .. 6 loop perform private.store_goal(ids[i], s.id, private.demo_goal(i, s.number)); end loop;
  perform private.build_fixtures(s.id);
  update public.seasons set status = 'active', started_at = private.clock() where id = s.id returning * into s;
  perform private.activity(p_league, s.id, 'season_started', null, jsonb_build_object('season', p_name));

  for gw in select * from public.gameweeks where season_id = s.id and number <= p_play + 1 order by number loop
    exit when gw.starts_at > now();
    perform set_config('ffl.now', (gw.starts_at + interval '1 minute')::text, true);
    perform private.process_season(s.id);
    if gw.number = p_cup - 1 then
      perform private.build_cup(s.id, p_name || ' Cup', null, p_cup);
      perform private.activity(p_league, s.id, 'cup_drawn', null, jsonb_build_object('cup', p_name || ' Cup'));
    end if;
    for i in 1 .. 6 loop
      continue when private.demo_roll(ids[i], s.number || 'x' || gw.number) < 0.05; -- everyone forgets sometimes
      continue when gw.number > p_play and i not in (1, 4, 5); -- the live gameweek is only part done
      perform set_config('ffl.now', least(gw.deadline_at - make_interval(mins => (private.demo_roll(ids[i], 't' || gw.number) * 2000)::int), now())::text, true);
      perform private.demo_submit(i, ids[i], s, gw);
    end loop;
    if gw.number <= p_play then
      perform set_config('ffl.now', (gw.closes_at + interval '1 hour')::text, true);
      for c in select id from public.checkins where gameweek_id = gw.id and status = 'submitted' loop perform private.write_score(c.id, null); end loop;
      perform private.process_season(s.id);
    end if;
  end loop;
  perform set_config('ffl.now', '', true);
end $$;

create function private.build_demo(p_owner uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_monday date := date_trunc('week', now() at time zone 'Europe/London')::date;
begin
  delete from public.leagues where owner_id = p_owner and is_demo;
  insert into public.leagues (name, description, owner_id, is_demo, created_at)
  values ('Sunday Grinders (demo)', 'Six fictional players, one finished season and one in full swing. Nothing here touches your real leagues.', p_owner, true, now() - interval '140 days') returning id into v_id;
  insert into public.league_members (league_id, user_id, role, joined_at) values (v_id, p_owner, 'owner', now());
  insert into public.league_members (league_id, user_id, joined_at) select v_id, id, now() - interval '139 days' from public.profiles where is_demo;
  insert into public.scoring_configs (league_id, created_at) values (v_id, now() - interval '140 days');
  perform private.demo_season(v_id, 'Autumn Season', 8, v_monday - 7 * 18, 8, 6);
  perform private.demo_season(v_id, 'Winter Season', 12, v_monday - 7 * 8, 8, 10);
  return v_id;
end $$;

-- Creates the caller's sandbox, or resets it to a fresh copy.
create function public.load_demo() returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return private.build_demo(private.require_user());
end $$;

create function public.remove_demo() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.leagues where owner_id = private.require_user() and is_demo;
end $$;

revoke execute on function private.demo_roll(uuid, text), private.demo_goal(int, int), private.demo_submit(int, uuid, public.seasons, public.gameweeks),
  private.demo_season(uuid, text, int, date, int, int), private.build_demo(uuid) from public;
revoke execute on function public.load_demo(), public.remove_demo() from public, anon;
grant execute on function public.load_demo(), public.remove_demo() to authenticated;
