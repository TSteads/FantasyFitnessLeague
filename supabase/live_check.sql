-- A safe check of a hosted database. Paste it into the SQL Editor and run it.
-- It plays a gameweek with made-up players through the same permissions real users have,
-- then always ends in an error, which undoes everything. Nothing is saved.
-- Good result: the error text starts with "LIVE CHECK PASSED".
do $$
declare
  u uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  v_league uuid; v_season uuid; v_gw uuid; v_code text; v_demo uuid; t text; n int;
  v_table jsonb; v_results int; v_seen text := ''; v_write text; v_demo_info text;
  v_goal jsonb := '{"category":"maintenance","goal_type":"habit","objective":"Walk more","weekly_workouts":4,"nutrition_objective":"Eat vegetables daily","metric_name":"Walks","habit_full":10,"habit_partial":5}';
begin
  for i in 1..4 loop
    insert into auth.users (id, email, raw_user_meta_data)
    values (u[i], 'live_check_' || i || '@example.test', jsonb_build_object('username', 'live_check_' || i, 'display_name', 'Player ' || i));
  end loop;

  perform set_config('ffl.now', '2027-02-20T12:00:00Z', true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  v_league := public.create_league('Live check', '', 'UTC', false, true);
  select code into v_code from public.invitations where league_id = v_league;
  for i in 2..3 loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', u[i], 'role', 'authenticated')::text, true);
    perform public.join_league(v_code);
  end loop;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  v_season := public.save_season(v_league, null, 'Season', 4, '2027-03-01', '00:00', 6, '21:00', 0, 4);
  for i in 1..3 loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', u[i], 'role', 'authenticated')::text, true);
    perform public.save_goal(v_season, v_goal);
  end loop;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  perform public.start_season(v_season);

  -- Gameweek 1: player 1 does everything, player 2 half, player 3 forgets.
  perform set_config('ffl.now', '2027-03-03T12:00:00Z', true);
  perform public.sync_league(v_league);
  select id into v_gw from public.gameweeks where season_id = v_season and number = 1;
  perform public.submit_checkin(v_gw, '{"workouts_done":4,"nutrition":"full","habit_count":10}');
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u[2], 'role', 'authenticated')::text, true);
  perform public.submit_checkin(v_gw, '{"workouts_done":2,"nutrition":"partial","habit_count":5}');
  perform set_config('ffl.now', '2027-03-09T12:00:00Z', true);
  perform public.sync_league(v_league);
  select jsonb_agg(to_jsonb(s)) into v_table from public.get_standings(v_season) s;
  select count(*) into v_results from public.fixture_results where season_id = v_season;

  -- An outsider: what can they read, and can they write?
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u[4], 'role', 'authenticated')::text, true);
  for t in select tablename from pg_tables where schemaname = 'public' order by 1 loop
    execute format('select count(*) from public.%I', t) into n;
    if n > 0 then v_seen := v_seen || t || ':' || n || ' '; end if;
  end loop;
  select count(*) into n from public.leagues;
  begin
    insert into public.leagues (name, owner_id) values ('Should fail', u[4]);
    v_write := 'ALLOWED';
  exception when insufficient_privilege then v_write := 'refused';
  end;

  -- The demo league, built for the outsider at the real time.
  perform set_config('ffl.now', '', true);
  v_demo := public.load_demo();
  select string_agg(x.status || ':' || x.c, ' ') into v_demo_info from (select g.status, count(*) c from public.gameweeks g join public.seasons s on s.id = g.season_id where s.league_id = v_demo group by g.status) x;
  execute 'reset role';

  raise exception 'LIVE CHECK % | results: % | table: % | outsider sees: % | direct write: % | demo: %',
    case when v_results = 2 and n = 0 and v_write = 'refused' and v_demo is not null then 'PASSED' else 'FAILED' end,
    v_results, v_table, v_seen, v_write, v_demo_info;
end $$;
