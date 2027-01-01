-- The competition engine. Nothing here is callable through the API: it lives in the private schema.

-- All time checks use this clock. The override can only be set by someone with direct SQL access
-- (tests and the demo builder use it to replay a season); API requests cannot set it.
create function private.clock() returns timestamptz
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('ffl.now', true), '')::timestamptz, now())
$$;

-- ───────────────────────────── Permissions ─────────────────────────────
create function private.is_member(p_league uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.league_members
    where league_id = p_league and user_id = auth.uid() and status = 'active')
$$;

create function private.is_admin(p_league uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.league_members
    where league_id = p_league and user_id = auth.uid() and status = 'active' and role in ('owner', 'admin'))
$$;

create function private.is_owner(p_league uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.league_members
    where league_id = p_league and user_id = auth.uid() and status = 'active' and role = 'owner')
$$;

create function private.season_league(p_season uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select league_id from public.seasons where id = p_season
$$;

-- Can the signed-in user know this person exists?
create function private.shares_league(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.league_members me
    join public.league_members other on other.league_id = me.league_id
    where me.user_id = auth.uid() and me.status = 'active' and other.user_id = p_user
      and (other.status in ('active', 'left', 'removed')
        or (other.status = 'pending' and me.role in ('owner', 'admin'))))
$$;

-- Applies a player's own privacy choice. Demo players are fictional, so their sandbox owner sees all.
create function private.can_view(p_user uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user = auth.uid()
    or exists (
      select 1 from public.leagues l
      join public.league_members m on m.league_id = l.id and m.user_id = p_user
      join public.profiles p on p.id = p_user and p.is_demo
      where l.is_demo and l.owner_id = auth.uid())
    or exists (
      select 1
      from public.privacy_settings s
      join public.league_members other on other.user_id = s.user_id and other.status = 'active'
      join public.league_members me on me.league_id = other.league_id and me.user_id = auth.uid() and me.status = 'active'
      where s.user_id = p_user
        and case p_kind when 'weight' then s.weight when 'measurements' then s.measurements
              when 'photos' then s.photos when 'stats' then s.stats end
            = any (case when me.role in ('owner', 'admin') then array['admins', 'league'] else array['league'] end))
$$;

create function private.require_user() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and deleted_at is null) then
    raise exception 'Please log in first.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function private.require_admin(p_league uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if p_league is null or not private.is_admin(p_league) then
    raise exception 'Only a league administrator can do that.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- ───────────────────────────── Records ─────────────────────────────
create function private.audit(p_league uuid, p_actor uuid, p_action text, p_subject uuid default null, p_detail jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (league_id, actor_id, action, subject_id, detail, created_at)
  values (p_league, p_actor, p_action, p_subject, p_detail, private.clock())
$$;

create function private.activity(p_league uuid, p_season uuid, p_kind text, p_user uuid default null, p_detail jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.activity_events (league_id, season_id, kind, user_id, detail, created_at)
  values (p_league, p_season, p_kind, p_user, p_detail, private.clock())
$$;

create function private.notify(p_user uuid, p_league uuid, p_title text, p_body text, p_href text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, league_id, title, body, href, created_at)
  select p_user, p_league, p_title, p_body, p_href, private.clock()
  from public.profiles where id = p_user and not is_demo and deleted_at is null
$$;

create function private.notify_admins(p_league uuid, p_title text, p_body text, p_href text)
returns void language sql security definer set search_path = '' as $$
  select private.notify(user_id, p_league, p_title, p_body, p_href)
  from public.league_members where league_id = p_league and status = 'active' and role in ('owner', 'admin')
$$;

-- ───────────────────────────── Scoring ─────────────────────────────
-- Goals are judged against the player's own agreed path, as a percentage of their own start.
-- Going faster than planned, or beyond the target, never earns more than "full".
create function private.evaluate_goal(
  p_goal public.goals, p_gameweek int, p_weeks int, p_weight numeric, p_metric numeric, p_habit int,
  p_previous_weight numeric, p_weeks_since int,
  out result text, out progress numeric, out weight_change numeric, out flags text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.goal_private;
  v_elapsed int := greatest(p_gameweek - p_goal.effective_from + 1, 1);
  v_total int := greatest(p_weeks - p_goal.effective_from + 1, 1);
  v_expected numeric; -- share of the whole goal that should be done by now
  v_actual numeric;   -- share that is done
  v_tolerance numeric;
  v_size numeric;
  v_rate numeric;
begin
  result := 'none'; flags := '{}';
  select * into g from public.goal_private where goal_id = p_goal.id;
  if p_weight is not null and g.start_weight is not null then
    weight_change := round((p_weight - g.start_weight) / g.start_weight * 100, 2);
  end if;
  v_expected := least(v_elapsed::numeric / v_total, 1);

  if p_goal.goal_type = 'habit' then
    if p_habit is null then flags := array['no_measurement']; return; end if;
    progress := least(round(p_habit::numeric / p_goal.habit_full * 100, 1), 100);
    result := case when p_habit >= p_goal.habit_full then 'full' when p_habit >= p_goal.habit_partial then 'partial' else 'none' end;
    return;
  end if;

  if p_goal.goal_type = 'weight_range' then
    if p_weight is null then flags := array['no_measurement']; return; end if;
    if p_weight between g.range_min and g.range_max then
      result := 'full'; progress := 100;
    elsif p_weight between g.range_min * 0.99 and g.range_max * 1.01 then
      result := 'partial'; progress := 50;
    else
      progress := 0;
    end if;
  else
    if p_goal.goal_type = 'weight_change' then
      if p_weight is null then flags := array['no_measurement']; return; end if;
      v_size := abs(g.target_weight - g.start_weight) / g.start_weight * 100;
      v_actual := (p_weight - g.start_weight) / (g.target_weight - g.start_weight);
      -- Half a percent of body weight is normal day-to-day fluctuation.
      v_tolerance := greatest(0.10, 0.5 / v_size);
    else
      if p_metric is null then flags := array['no_measurement']; return; end if;
      v_actual := (p_metric - g.metric_start) / (g.metric_target - g.metric_start);
      v_tolerance := 0.10;
    end if;
    result := case
      when v_actual >= v_expected - v_tolerance then 'full'
      when v_actual >= v_expected * p_goal.partial_pct / 100.0 - v_tolerance then 'partial'
      else 'none' end;
    progress := round(least(greatest(v_actual, 0), 1) * 100, 1);
    -- More than 2% of body weight past the target is not rewarded as a full result.
    if p_goal.goal_type = 'weight_change' and (v_actual - 1) * v_size > 2 then
      flags := flags || 'beyond_goal'::text;
      if result = 'full' then result := 'partial'; end if;
    end if;
  end if;

  if p_weight is not null and p_previous_weight is not null then
    v_rate := abs(p_weight - p_previous_weight) / p_previous_weight * 100 / greatest(p_weeks_since, 1);
    if v_rate > 2 then
      flags := flags || 'rapid_change'::text;
      if p_goal.goal_type in ('weight_change', 'weight_range') and result = 'full' then result := 'partial'; end if;
    end if;
  end if;
end $$;

create function private.calculate_points(p_config public.scoring_configs, c public.checkins) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('goal', goal, 'workouts', workouts, 'nutrition', nutrition, 'checkin', checkin,
    'total', goal + workouts + nutrition + checkin, 'max', p_config.total)
  from (select
    case c.goal_result when 'full' then p_config.goal_max when 'partial' then p_config.goal_partial else 0 end as goal,
    round(p_config.workouts_max * least(c.workouts_done, c.workouts_planned) / c.workouts_planned, 1) as workouts,
    case c.nutrition when 'full' then p_config.nutrition_max when 'partial' then round(p_config.nutrition_max / 2, 1) else 0 end as nutrition,
    case when c.is_late then 0 else p_config.checkin_max end as checkin) x
$$;

create function private.active_goal(p_season uuid, p_user uuid, p_gameweek int) returns public.goals
language sql stable security definer set search_path = '' as $$
  select * from public.goals
  where season_id = p_season and user_id = p_user and status in ('active', 'superseded') and effective_from <= p_gameweek
  order by effective_from desc, version desc limit 1
$$;

create function private.read_number(p jsonb, p_key text, p_min numeric, p_max numeric, p_label text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare v numeric;
begin
  if p ->> p_key is null or btrim(p ->> p_key) = '' then return null; end if;
  begin v := (p ->> p_key)::numeric; exception when others then raise exception '% must be a number.', p_label; end;
  if v = 'NaN'::numeric or v < p_min or v > p_max then
    raise exception '% must be between % and %.', p_label, p_min, p_max;
  end if;
  return v;
end $$;

create function private.revise(p_checkin uuid, p_kind text, p_actor uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.checkins; v_id uuid;
begin
  select * into c from public.checkins where id = p_checkin;
  insert into public.checkin_revisions (checkin_id, version, kind, actor_id, reason, snapshot, created_at)
  values (c.id, c.version, p_kind, p_actor, p_reason, jsonb_build_object(
    'workouts_done', c.workouts_done, 'workouts_planned', c.workouts_planned, 'nutrition', c.nutrition,
    'goal_result', c.goal_result, 'is_late', c.is_late, 'points', c.provisional), private.clock())
  returning id into v_id;
  if p_kind in ('submitted', 'edited') then
    insert into public.checkin_revision_private (revision_id, user_id, snapshot)
    select v_id, c.user_id, jsonb_build_object('weight_kg', p.weight_kg, 'metric_value', p.metric_value,
      'habit_count', c.habit_count, 'measurements', p.measurements, 'notes', p.notes)
    from public.checkin_private p where p.checkin_id = c.id;
  end if;
end $$;

-- Validates and stores a submission. Window and permission checks happen in the caller.
create function private.store_checkin(p_user uuid, p_gameweek uuid, p jsonb, p_late boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  gw public.gameweeks; s public.seasons; g public.goals; cfg public.scoring_configs; c public.checkins;
  ev record; prev record; v_lift jsonb; v_key text; v_measure jsonb := '{}'; v_num numeric;
  v_weight numeric; v_metric numeric; v_habit int; v_workouts int; v_nutrition text; v_notes text; v_kind text;
begin
  select * into gw from public.gameweeks where id = p_gameweek;
  select * into s from public.seasons where id = gw.season_id;
  g := private.active_goal(s.id, p_user, gw.number);
  if g.id is null then raise exception 'Set your season goal before checking in.'; end if;

  v_workouts := private.read_number(p, 'workouts_done', 0, 21, 'Workouts completed');
  if v_workouts is null then raise exception 'Enter how many workouts you completed.'; end if;
  v_nutrition := p ->> 'nutrition';
  if v_nutrition is null or v_nutrition not in ('full', 'partial', 'none') then
    raise exception 'Choose how your nutrition objective went.';
  end if;
  v_weight := round(private.read_number(p, 'weight_kg', 30, 350, 'Weight'), 1);
  v_metric := round(private.read_number(p, 'metric_value', 0, 999999, coalesce(g.metric_name, 'Measurement')), 2);
  v_habit := private.read_number(p, 'habit_count', 0, 200, 'Goal count');
  v_notes := nullif(btrim(coalesce(p ->> 'notes', '')), '');
  if char_length(v_notes) > 1000 then raise exception 'Notes can be up to 1000 characters.'; end if;
  foreach v_key in array array['waist', 'chest', 'hips', 'arm', 'thigh'] loop
    v_num := private.read_number(coalesce(p -> 'measurements', '{}'), v_key, 10, 300, initcap(v_key));
    if v_num is not null then v_measure := v_measure || jsonb_build_object(v_key, round(v_num, 1)); end if;
  end loop;

  -- Pace is judged from the last weigh-in, or from the starting weight.
  select cp.weight_kg as weight, gw.number - g2.number as weeks into prev
  from public.checkins c2
  join public.checkin_private cp on cp.checkin_id = c2.id
  join public.gameweeks g2 on g2.id = c2.gameweek_id
  where c2.season_id = s.id and c2.user_id = p_user and g2.number < gw.number and cp.weight_kg is not null
  order by g2.number desc limit 1;
  if not found then
    select gp.start_weight as weight, gw.number - g.effective_from + 1 as weeks into prev
    from public.goal_private gp where gp.goal_id = g.id;
  end if;

  select * into ev from private.evaluate_goal(g, gw.number, s.weeks, v_weight, v_metric, v_habit, prev.weight, prev.weeks);
  select * into cfg from public.scoring_configs where id = gw.scoring_config_id;

  insert into public.checkins as t (gameweek_id, season_id, user_id, goal_id, workouts_planned, workouts_done, nutrition,
    habit_count, goal_result, goal_progress_pct, weight_change_pct, flags, is_late, submitted_at)
  values (gw.id, s.id, p_user, g.id, g.weekly_workouts, v_workouts, v_nutrition,
    v_habit, ev.result, ev.progress, ev.weight_change, ev.flags, p_late, private.clock())
  on conflict (gameweek_id, user_id) do update set
    goal_id = excluded.goal_id, workouts_planned = excluded.workouts_planned, workouts_done = excluded.workouts_done,
    nutrition = excluded.nutrition, habit_count = excluded.habit_count, goal_result = excluded.goal_result,
    goal_overridden = false, goal_progress_pct = excluded.goal_progress_pct, weight_change_pct = excluded.weight_change_pct,
    flags = excluded.flags, status = 'submitted', version = t.version + 1, submitted_at = excluded.submitted_at,
    reopen_until = null, reopen_requested_at = null, reopen_reason = null, reviewed_by = null, reviewed_at = null
  returning * into c;
  v_kind := case when c.version = 1 then 'submitted' else 'edited' end;
  update public.checkins set provisional = private.calculate_points(cfg, c) where id = c.id returning * into c;

  insert into public.checkin_private (checkin_id, user_id, weight_kg, metric_value, measurements, notes)
  values (c.id, p_user, v_weight, v_metric, v_measure, v_notes)
  on conflict (checkin_id) do update set weight_kg = excluded.weight_kg, metric_value = excluded.metric_value,
    measurements = excluded.measurements, notes = excluded.notes;

  delete from public.strength_logs where checkin_id = c.id;
  if jsonb_typeof(p -> 'strength') = 'array' then
    if jsonb_array_length(p -> 'strength') > 10 then raise exception 'Log up to 10 lifts per check-in.'; end if;
    for v_lift in select * from jsonb_array_elements(p -> 'strength') loop
      if char_length(btrim(coalesce(v_lift ->> 'exercise', ''))) not between 2 and 40 then
        raise exception 'Give each lift a name (2 to 40 characters).';
      end if;
      insert into public.strength_logs (checkin_id, user_id, exercise, weight_kg, reps)
      values (c.id, p_user, btrim(v_lift ->> 'exercise'),
        coalesce(private.read_number(v_lift, 'weight_kg', 0, 600, 'Lift weight'), 0),
        coalesce(private.read_number(v_lift, 'reps', 1, 100, 'Reps'), 1));
    end loop;
  end if;
  perform private.revise(c.id, v_kind, p_user, null);
  return c.id;
end $$;

create function private.write_score(p_checkin uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.checkins; cfg public.scoring_configs; pts jsonb;
begin
  select * into c from public.checkins where id = p_checkin;
  select sc.* into cfg from public.scoring_configs sc join public.gameweeks g on g.scoring_config_id = sc.id where g.id = c.gameweek_id;
  pts := private.calculate_points(cfg, c);
  update public.checkins set status = 'approved', provisional = pts, reviewed_by = p_actor, reviewed_at = private.clock(),
    reopen_until = null, reopen_requested_at = null, reopen_reason = null where id = c.id;
  insert into public.scores (gameweek_id, season_id, user_id, checkin_id, scoring_config_id, goal_points, workout_points,
    nutrition_points, checkin_points, submitted, is_perfect, confirmed_by, confirmed_at)
  values (c.gameweek_id, c.season_id, c.user_id, c.id, cfg.id, (pts ->> 'goal')::numeric, (pts ->> 'workouts')::numeric,
    (pts ->> 'nutrition')::numeric, (pts ->> 'checkin')::numeric, true,
    (pts ->> 'total')::numeric = cfg.total, p_actor, private.clock())
  on conflict (gameweek_id, user_id) do update set checkin_id = excluded.checkin_id, goal_points = excluded.goal_points,
    workout_points = excluded.workout_points, nutrition_points = excluded.nutrition_points, checkin_points = excluded.checkin_points,
    submitted = true, is_perfect = excluded.is_perfect, confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;
end $$;

-- ───────────────────────────── League tables ─────────────────────────────
-- Always computed from confirmed results, so the tables can never drift from the scores.
create function private.league_table(p_season uuid, p_upto int default null)
returns table (user_id uuid, fitness_points numeric, completed int, perfect int, played int, won int, drawn int, lost int,
  points_for numeric, points_against numeric, points_difference numeric, league_points int, h2h_record int,
  overall_position int, h2h_position int)
language sql stable security definer set search_path = '' as $$
  with gws as (
    select id, number from public.gameweeks
    where season_id = p_season and status = 'confirmed' and (p_upto is null or number <= p_upto)
  ), players as (
    select sp.user_id from public.season_players sp where sp.season_id = p_season
  ), fitness as (
    select p.user_id, coalesce(sum(s.total), 0) as pts, count(*) filter (where s.submitted)::int as completed,
      count(*) filter (where s.is_perfect)::int as perfect
    from players p left join (select sc.* from public.scores sc join gws on gws.id = sc.gameweek_id) s on s.user_id = p.user_id
    group by p.user_id
  ), matches as (
    select x.home_id as uid, x.away_id as opp, r.home_points as pf, r.away_points as pa,
      case r.outcome when 'home' then 3 when 'draw' then 1 else 0 end as lp
    from public.fixture_results r join public.fixtures x on x.id = r.fixture_id join gws on gws.id = r.gameweek_id
    where r.outcome <> 'bye'
    union all
    select x.away_id, x.home_id, r.away_points, r.home_points, case r.outcome when 'away' then 3 when 'draw' then 1 else 0 end
    from public.fixture_results r join public.fixtures x on x.id = r.fixture_id join gws on gws.id = r.gameweek_id
    where r.outcome <> 'bye'
  ), h2h as (
    select p.user_id, count(m.uid)::int as played, count(*) filter (where m.lp = 3)::int as won,
      count(*) filter (where m.lp = 1)::int as drawn, count(*) filter (where m.lp = 0)::int as lost,
      coalesce(sum(m.pf), 0) as pf, coalesce(sum(m.pa), 0) as pa, coalesce(sum(m.lp), 0)::int as lp
    from players p left join matches m on m.uid = p.user_id group by p.user_id
  ), mini as ( -- points earned only against the players you are level with
    select m.uid, sum(m.lp)::int as pts from matches m
    join h2h a on a.user_id = m.uid join h2h b on b.user_id = m.opp and b.lp = a.lp group by m.uid
  )
  select f.user_id, f.pts, f.completed, f.perfect, h.played, h.won, h.drawn, h.lost, h.pf, h.pa, h.pf - h.pa, h.lp,
    coalesce(mini.pts, 0),
    rank() over (order by f.pts desc, f.completed desc, f.perfect desc)::int,
    rank() over (order by h.lp desc, coalesce(mini.pts, 0) desc, h.pf - h.pa desc, f.pts desc)::int
  from fitness f join h2h h on h.user_id = f.user_id left join mini on mini.uid = f.user_id
$$;

-- ───────────────────────────── Calendar and fixtures ─────────────────────────────
create function private.build_gameweeks(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.seasons; v_tz text; v_cfg uuid;
begin
  select * into s from public.seasons where id = p_season;
  select timezone into v_tz from public.leagues where id = s.league_id;
  select id into v_cfg from public.scoring_configs where league_id = s.league_id order by created_at desc limit 1;
  delete from public.gameweeks where season_id = s.id and number > s.weeks;
  insert into public.gameweeks (season_id, number, starts_at, deadline_at, closes_at, scoring_config_id)
  select s.id, n,
    (s.start_date + 7 * (n - 1) + s.start_time) at time zone v_tz,
    (s.start_date + 7 * (n - 1) + s.deadline_day + s.deadline_time) at time zone v_tz,
    (s.start_date + 7 * (n - 1) + s.deadline_day + s.deadline_time) at time zone v_tz + make_interval(hours => s.late_hours),
    v_cfg
  from generate_series(1, s.weeks) n
  on conflict (season_id, number) do update set starts_at = excluded.starts_at, deadline_at = excluded.deadline_at,
    closes_at = excluded.closes_at, scoring_config_id = excluded.scoring_config_id
  where public.gameweeks.status = 'scheduled';
end $$;

-- Circle-method round robin. Each cycle plays everyone once; repeat cycles swap home and away.
-- With an odd number the empty seat rotates, so byes never differ by more than one.
create function private.build_fixtures(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p uuid[]; n int; gw record; r int; cycle int; a uuid; b uuid; t uuid; i int;
begin
  select array_agg(user_id order by random()) into p from public.season_players where season_id = p_season and status = 'active';
  n := coalesce(array_length(p, 1), 0);
  if n < 2 then raise exception 'At least two players need a goal before fixtures can be made.'; end if;
  if n % 2 = 1 then p := array_append(p, null::uuid); n := n + 1; end if;
  delete from public.fixtures where season_id = p_season;
  for gw in select id, number from public.gameweeks where season_id = p_season order by number loop
    r := (gw.number - 1) % (n - 1); cycle := (gw.number - 1) / (n - 1);
    for i in 0 .. n / 2 - 1 loop
      a := p[(r + i) % (n - 1) + 1];
      b := case when i = 0 then p[n] else p[(r + n - 1 - i) % (n - 1) + 1] end;
      if (cycle + case when i = 0 then r else i end) % 2 = 1 then t := a; a := b; b := t; end if;
      if a is null then a := b; b := null; end if;
      insert into public.fixtures (season_id, gameweek_id, home_id, away_id) values (p_season, gw.id, a, b);
    end loop;
  end loop;
end $$;

-- ───────────────────────────── Cup ─────────────────────────────
create function private.build_cup(p_season uuid, p_name text, p_qualifiers int, p_start int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.seasons; v_cup uuid; n int; rounds int; size int; ord int[] := array[1]; nxt int[]; x int; r int; i int; h uuid; a uuid;
begin
  select * into s from public.seasons where id = p_season;
  select count(*) into n from public.season_players where season_id = p_season and status = 'active';
  if p_qualifiers is not null then n := least(n, p_qualifiers); end if;
  if n < 2 then raise exception 'A cup needs at least two players.'; end if;
  rounds := ceil(log(2, n))::int; size := 2 ^ rounds;
  if p_start + rounds - 1 > s.weeks then
    raise exception 'This cup needs % rounds. Start it in gameweek % or earlier.', rounds, s.weeks - rounds + 1;
  end if;
  insert into public.cups (season_id, name, start_gameweek, rounds, qualifiers)
  values (p_season, p_name, p_start, rounds, p_qualifiers) returning id into v_cup;
  insert into public.cup_entries (cup_id, user_id, seed)
  select v_cup, q.user_id, q.seed from (
    select t.user_id, row_number() over (order by t.overall_position, t.h2h_position, sp.joined_at, t.user_id) as seed
    from private.league_table(p_season) t
    join public.season_players sp on sp.season_id = p_season and sp.user_id = t.user_id and sp.status = 'active') q
  where q.seed <= n;
  -- Standard bracket order keeps the top seeds apart and gives them any byes.
  while array_length(ord, 1) < size loop
    nxt := '{}';
    foreach x in array ord loop nxt := nxt || x || (array_length(ord, 1) * 2 + 1 - x); end loop;
    ord := nxt;
  end loop;
  for r in 1 .. rounds loop
    for i in 1 .. size / (2 ^ r)::int loop
      h := null; a := null;
      if r = 1 then
        select user_id into h from public.cup_entries where cup_id = v_cup and seed = ord[i * 2 - 1];
        select user_id into a from public.cup_entries where cup_id = v_cup and seed = ord[i * 2];
      end if;
      insert into public.cup_ties (cup_id, round, slot, gameweek_id, home_id, away_id, winner_id, decided_by)
      select v_cup, r, i, g.id, h, a, case when r = 1 and a is null then h end, case when r = 1 and a is null then 'bye' end
      from public.gameweeks g where g.season_id = p_season and g.number = p_start + r - 1;
    end loop;
  end loop;
  perform private.advance_cup(v_cup, 1);
  return v_cup;
end $$;

create function private.advance_cup(p_cup uuid, p_round int) returns void
language sql security definer set search_path = '' as $$
  update public.cup_ties n set
    home_id = (select winner_id from public.cup_ties where cup_id = p_cup and round = p_round and slot = n.slot * 2 - 1),
    away_id = (select winner_id from public.cup_ties where cup_id = p_cup and round = p_round and slot = n.slot * 2)
  where n.cup_id = p_cup and n.round = p_round + 1
$$;

create function private.settle_cup(p_gameweek uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t record; h public.scores; a public.scores; v_win uuid; v_by text; v_cup public.cups; v_round int;
begin
  -- A late correction never rewrites a cup round once the next one has been played.
  if exists (select 1 from public.cup_ties t1 join public.cup_ties t2 on t2.cup_id = t1.cup_id and t2.round = t1.round + 1
      where t1.gameweek_id = p_gameweek and t2.home_points is not null) then return; end if;
  for t in select ct.* from public.cup_ties ct join public.cups c on c.id = ct.cup_id and c.status = 'active'
    where ct.gameweek_id = p_gameweek and ct.home_id is not null and ct.away_id is not null loop
    select * into h from public.scores where gameweek_id = p_gameweek and user_id = t.home_id;
    select * into a from public.scores where gameweek_id = p_gameweek and user_id = t.away_id;
    v_by := case when h.total <> a.total then 'points' when h.goal_points <> a.goal_points then 'goal'
      when h.workout_points <> a.workout_points then 'workouts' else 'seed' end;
    v_win := case v_by
      when 'points' then case when h.total > a.total then t.home_id else t.away_id end
      when 'goal' then case when h.goal_points > a.goal_points then t.home_id else t.away_id end
      when 'workouts' then case when h.workout_points > a.workout_points then t.home_id else t.away_id end
      else (select user_id from public.cup_entries where cup_id = t.cup_id and user_id in (t.home_id, t.away_id) order by seed limit 1) end;
    update public.cup_ties set home_points = h.total, away_points = a.total, winner_id = v_win, decided_by = v_by where id = t.id;
  end loop;
  select c.* into v_cup from public.cups c join public.cup_ties ct on ct.cup_id = c.id
    where ct.gameweek_id = p_gameweek and c.status = 'active' limit 1;
  if v_cup.id is not null then
    select round into v_round from public.cup_ties where cup_id = v_cup.id and gameweek_id = p_gameweek limit 1;
    perform private.advance_cup(v_cup.id, v_round);
  end if;
end $$;

-- ───────────────────────────── Honours ─────────────────────────────
create function private.award(p_gw public.gameweeks, p_league uuid, p_kind text, p_user uuid, p_value numeric) returns void
language sql security definer set search_path = '' as $$
  insert into public.awards (league_id, season_id, gameweek_id, scope, kind, user_id, value, created_at)
  values (p_league, p_gw.season_id, p_gw.id, 'week', p_kind, p_user, p_value, private.clock()) on conflict do nothing
$$;

create function private.week_awards(p_gameweek uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare gw public.gameweeks; v_league uuid; v_max numeric;
begin
  select * into gw from public.gameweeks where id = p_gameweek;
  v_league := private.season_league(gw.season_id);
  select total into v_max from public.scoring_configs where id = gw.scoring_config_id;
  delete from public.awards where gameweek_id = gw.id and scope = 'week';

  perform private.award(gw, v_league, 'highest_scorer', user_id, total) from (
    select user_id, total, rank() over (order by total desc) rk from public.scores where gameweek_id = gw.id and submitted) x
  where rk = 1 and total > 0;

  perform private.award(gw, v_league, 'perfect_week', user_id, total) from public.scores where gameweek_id = gw.id and is_perfect;

  perform private.award(gw, v_league, 'biggest_improvement', user_id, gain) from (
    select c.user_id, c.total - p.total as gain, rank() over (order by c.total - p.total desc) rk
    from public.scores c
    join public.gameweeks pg on pg.season_id = gw.season_id and pg.number = gw.number - 1
    join public.scores p on p.gameweek_id = pg.id and p.user_id = c.user_id and p.submitted
    where c.gameweek_id = gw.id and c.submitted) x
  where rk = 1 and gain > 0;

  -- Lost last time out, won this time: the biggest winning margin takes it.
  perform private.award(gw, v_league, 'best_comeback', uid, margin) from (
    select now_m.uid, now_m.margin, rank() over (order by now_m.margin desc) rk
    from private.match_log(gw.season_id) now_m
    join private.match_log(gw.season_id) was on was.uid = now_m.uid and was.seq = now_m.seq - 1 and was.margin < 0
    where now_m.gameweek = gw.number and now_m.margin > 0) x
  where rk = 1;

  -- Smallest spread over the last three gameweeks, among players averaging at least half marks.
  perform private.award(gw, v_league, 'most_consistent', user_id, round(av, 1)) from (
    select s.user_id, avg(s.total) av, rank() over (order by stddev_pop(s.total), avg(s.total) desc) rk
    from public.scores s join public.gameweeks g on g.id = s.gameweek_id
    where g.season_id = gw.season_id and g.status = 'confirmed' and g.number between gw.number - 2 and gw.number and s.submitted
    group by s.user_id having count(*) = 3 and avg(s.total) >= v_max / 2) x
  where rk = 1 and gw.number >= 3;
end $$;

create function private.match_log(p_season uuid)
returns table (uid uuid, gameweek int, seq int, margin numeric)
language sql stable security definer set search_path = '' as $$
  select m.uid, m.number, row_number() over (partition by m.uid order by m.number)::int, m.margin from (
    select x.home_id as uid, g.number, r.home_points - r.away_points as margin
    from public.fixture_results r join public.fixtures x on x.id = r.fixture_id join public.gameweeks g on g.id = r.gameweek_id
    where r.season_id = p_season and r.outcome <> 'bye' and g.status = 'confirmed'
    union all
    select x.away_id, g.number, r.away_points - r.home_points
    from public.fixture_results r join public.fixtures x on x.id = r.fixture_id join public.gameweeks g on g.id = r.gameweek_id
    where r.season_id = p_season and r.outcome <> 'bye' and g.status = 'confirmed') m
$$;

-- A "month" is a block of four gameweeks. The rating weighs points 60, goals 15, consistency 15, attendance 10.
create function private.month_award(p_season uuid, p_month int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_league uuid := private.season_league(p_season);
begin
  delete from public.awards where season_id = p_season and scope = 'month' and month = p_month;
  insert into public.awards (league_id, season_id, month, scope, kind, user_id, value, created_at)
  select v_league, p_season, p_month, 'month', 'player_of_the_month', user_id, rating, private.clock() from (
    select user_id, rating, rank() over (order by rating desc, pts desc) rk from (
      select s.user_id, sum(s.total) pts, round(
        60 * sum(s.total) / sum(c.total)
        + 15 * coalesce(sum(s.goal_points) / nullif(sum(c.goal_max), 0), 1)
        + 15 * greatest(1 - coalesce(stddev_pop(s.total), 0) / max(c.total) * 2, 0)
        + 10 * count(*) filter (where s.submitted)::numeric / count(*), 1) as rating
      from public.scores s
      join public.gameweeks g on g.id = s.gameweek_id and g.status = 'confirmed'
      join public.scoring_configs c on c.id = s.scoring_config_id
      join public.season_players sp on sp.season_id = s.season_id and sp.user_id = s.user_id and sp.status = 'active'
      where s.season_id = p_season and (g.number - 1) / 4 + 1 = p_month
      group by s.user_id having bool_or(s.submitted)) x) y
  where rk = 1;
end $$;

-- Rebuilds the achievements that come from results, so a corrected score also corrects the badges.
create function private.refresh_achievements(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_league uuid := private.season_league(p_season); r record;
begin
  for r in
    with base as (
      select s.user_id, g.id as gw, g.number, s.submitted, s.is_perfect,
        coalesce(c.workouts_done >= c.workouts_planned, false) as trained,
        coalesce(c.goal_result = 'full', false) as goal_full,
        sum(s.total) over (partition by s.user_id order by g.number) >= 100 as hundred,
        row_number() over (partition by s.user_id order by g.number) as seq
      from public.scores s join public.gameweeks g on g.id = s.gameweek_id and g.status = 'confirmed'
      left join public.checkins c on c.id = s.checkin_id
      where s.season_id = p_season
    ), flags as (
      select b.user_id, f.code, b.gw, b.seq, f.need, f.hit from base b
      cross join lateral (values ('first_checkin', 1, b.submitted), ('perfect_gameweek', 1, b.is_perfect),
        ('five_checkins', 5, b.submitted), ('iron_month', 4, b.trained), ('goal_machine', 4, b.goal_full),
        ('century', 1, b.hundred)) f (code, need, hit)
      union all
      select m.uid, w.code, g.id, m.seq, w.need, m.margin > 0
      from private.match_log(p_season) m join public.gameweeks g on g.season_id = p_season and g.number = m.gameweek
      cross join (values ('three_wins', 3), ('five_wins', 5)) w (code, need)
    ), runs as (
      select *, seq - row_number() over (partition by user_id, code order by seq) as island from flags where hit
    ), reached as (
      select user_id, code, gw, need, seq, row_number() over (partition by user_id, code, island order by seq) as len from runs
    ), earned as (
      select distinct on (user_id, code) user_id, code, gw from reached where len = need order by user_id, code, seq
    ), gone as (
      delete from public.player_achievements pa where pa.season_id = p_season
        and pa.code in ('first_checkin', 'perfect_gameweek', 'five_checkins', 'iron_month', 'goal_machine', 'century', 'three_wins', 'five_wins')
        and not exists (select 1 from earned e where e.user_id = pa.user_id and e.code = pa.code)
      returning 1
    )
    insert into public.player_achievements (user_id, code, league_id, season_id, gameweek_id, awarded_at)
    select e.user_id, e.code, v_league, p_season, e.gw, private.clock() from earned e
    where e.code <> 'first_checkin' or not exists (select 1 from public.player_achievements x
      where x.user_id = e.user_id and x.code = 'first_checkin' and x.league_id = v_league and x.season_id <> p_season)
    on conflict (user_id, season_id, code) do nothing
    returning user_id, code
  loop
    perform private.announce_achievement(v_league, p_season, r.user_id, r.code);
  end loop;
end $$;

create function private.announce_achievement(p_league uuid, p_season uuid, p_user uuid, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select name into v_name from public.achievements where code = p_code;
  perform private.activity(p_league, p_season, 'achievement', p_user, jsonb_build_object('code', p_code, 'name', v_name));
  perform private.notify(p_user, p_league, 'Achievement unlocked: ' || v_name, '', '/profile');
end $$;

create function private.season_honour(p_season uuid, p_kind text, p_user uuid, p_value numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_league uuid := private.season_league(p_season);
begin
  if p_user is null then return; end if;
  insert into public.awards (league_id, season_id, scope, kind, user_id, value, created_at)
  values (v_league, p_season, 'season', p_kind, p_user, p_value, private.clock()) on conflict do nothing;
  insert into public.player_achievements (user_id, code, league_id, season_id, awarded_at)
  values (p_user, p_kind, v_league, p_season, private.clock()) on conflict do nothing;
  if found then perform private.announce_achievement(v_league, p_season, p_user, p_kind); end if;
end $$;

-- ───────────────────────────── Gameweek lifecycle ─────────────────────────────
create function private.settle_results(p_gameweek uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.fixture_results (fixture_id, season_id, gameweek_id, home_points, away_points, outcome, confirmed_at)
  select f.id, f.season_id, f.gameweek_id, h.total, a.total,
    case when f.away_id is null then 'bye' when h.total > a.total then 'home' when h.total < a.total then 'away' else 'draw' end,
    private.clock()
  from public.fixtures f
  join public.scores h on h.gameweek_id = f.gameweek_id and h.user_id = f.home_id
  left join public.scores a on a.gameweek_id = f.gameweek_id and a.user_id = f.away_id
  where f.gameweek_id = p_gameweek
  on conflict (fixture_id) do update set home_points = excluded.home_points, away_points = excluded.away_points, outcome = excluded.outcome;
  perform private.settle_cup(p_gameweek);
end $$;

-- Returns true when the gameweek was confirmed by this call.
create function private.finalise_gameweek(p_gameweek uuid, p_actor uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare gw public.gameweeks; s public.seasons; v_auto boolean; v_final record; r record; c record;
begin
  select * into gw from public.gameweeks where id = p_gameweek for update;
  if gw.status not in ('open', 'closed') or gw.closes_at > private.clock() then return false; end if;
  select * into s from public.seasons where id = gw.season_id;
  if s.status <> 'active' then return false; end if;
  -- Gameweeks are confirmed in order so that form, streaks and the cup always build on settled results.
  if exists (select 1 from public.gameweeks where season_id = s.id and number < gw.number and status <> 'confirmed') then return false; end if;
  update public.checkins set status = 'submitted', reopen_until = null
    where gameweek_id = gw.id and status = 'reopened' and reopen_until <= private.clock();
  select auto_approve into v_auto from public.leagues where id = s.league_id;
  if v_auto then
    for c in select id from public.checkins where gameweek_id = gw.id and status = 'submitted' and reopen_requested_at is null loop
      perform private.write_score(c.id, null);
    end loop;
  end if;
  if exists (select 1 from public.checkins where gameweek_id = gw.id and status <> 'approved') then return false; end if;

  insert into public.scores (gameweek_id, season_id, user_id, scoring_config_id, submitted, confirmed_by, confirmed_at)
  select gw.id, s.id, sp.user_id, gw.scoring_config_id, false, p_actor, private.clock()
  from public.season_players sp where sp.season_id = s.id on conflict (gameweek_id, user_id) do nothing;
  update public.gameweeks set status = 'confirmed', confirmed_at = private.clock() where id = gw.id;
  perform private.settle_results(gw.id);

  perform private.activity(s.league_id, s.id, 'results_confirmed', null, jsonb_build_object('gameweek', gw.number));
  perform private.week_awards(gw.id);
  for r in select user_id, value from public.awards where gameweek_id = gw.id and kind = 'highest_scorer' loop
    perform private.activity(s.league_id, s.id, 'weekly_winner', r.user_id, jsonb_build_object('gameweek', gw.number, 'points', r.value));
  end loop;
  perform private.refresh_achievements(s.id);
  for r in select user_id, total from public.scores where gameweek_id = gw.id loop
    perform private.notify(r.user_id, s.league_id, 'Gameweek ' || gw.number || ' results are in',
      'You scored ' || trim_scale(r.total) || ' points.', '/fixtures');
  end loop;
  if gw.number % 4 = 0 or gw.number = s.weeks then
    perform private.month_award(s.id, (gw.number - 1) / 4 + 1);
    for r in select user_id from public.awards where season_id = s.id and scope = 'month' and month = (gw.number - 1) / 4 + 1 loop
      perform private.activity(s.league_id, s.id, 'player_of_the_month', r.user_id, jsonb_build_object('month', (gw.number - 1) / 4 + 1));
    end loop;
  end if;

  for v_final in
    select cu.id, t.winner_id, cu.name from public.cups cu join public.cup_ties t on t.cup_id = cu.id and t.round = cu.rounds
    where cu.season_id = s.id and cu.status = 'active' and t.gameweek_id = gw.id and t.winner_id is not null loop
    update public.cups set status = 'completed', winner_id = v_final.winner_id where id = v_final.id;
    perform private.activity(s.league_id, s.id, 'cup_won', v_final.winner_id, jsonb_build_object('cup', v_final.name));
    perform private.season_honour(s.id, 'cup_winner', v_final.winner_id, null);
  end loop;
  if gw.number = s.weeks then perform private.complete_season(s.id); end if;
  return true;
end $$;

create function private.complete_season(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.seasons; v_played int; r record;
begin
  select * into s from public.seasons where id = p_season for update;
  if s.status <> 'active' then return; end if;
  update public.gameweeks set status = 'cancelled' where season_id = s.id and status <> 'confirmed';
  select count(*) into v_played from public.gameweeks where season_id = s.id and status = 'confirmed';
  update public.cups set status = 'cancelled' where season_id = s.id and status = 'active';
  update public.goals set status = 'rejected', decided_at = private.clock() where season_id = s.id and status = 'pending';
  update public.seasons set status = case when v_played = 0 then 'cancelled' else 'completed' end, ended_at = private.clock() where id = s.id;
  if v_played = 0 then
    perform private.activity(s.league_id, s.id, 'season_cancelled', null, jsonb_build_object('season', s.name));
    return;
  end if;
  insert into public.season_standings
  select s.id, t.user_id, sp.category, t.overall_position, t.h2h_position, t.fitness_points, t.completed, t.perfect,
    t.won, t.drawn, t.lost, t.points_for, t.points_against, t.league_points
  from private.league_table(s.id) t join public.season_players sp on sp.season_id = s.id and sp.user_id = t.user_id;

  perform private.season_honour(s.id, 'season_champion', user_id, fitness_points)
    from public.season_standings where season_id = s.id and overall_position = 1 and fitness_points > 0;
  perform private.season_honour(s.id, 'h2h_champion', user_id, league_points)
    from public.season_standings where season_id = s.id and h2h_position = 1 and league_points > 0;

  -- The remaining awards need enough football to mean something.
  if v_played >= 4 then
    perform private.season_honour(s.id, 'most_improved', user_id, round(gain, 1)) from (
      select user_id, gain, rank() over (order by gain desc) rk from (
        select sc.user_id, avg(sc.total) filter (where g.number > v_played / 2) - avg(sc.total) filter (where g.number <= v_played / 2) as gain
        from public.scores sc join public.gameweeks g on g.id = sc.gameweek_id where sc.season_id = s.id and g.status = 'confirmed'
        group by sc.user_id having count(*) filter (where sc.submitted) >= v_played * 0.75) x) y
      where rk = 1 and gain > 0;
    perform private.season_honour(s.id, 'consistency_champion', user_id, round(av, 1)) from (
      select sc.user_id, avg(sc.total) av,
        rank() over (order by count(*) filter (where sc.submitted) desc, stddev_pop(sc.total), avg(sc.total) desc) rk
      from public.scores sc join public.gameweeks g on g.id = sc.gameweek_id
      join public.scoring_configs c on c.id = sc.scoring_config_id
      where sc.season_id = s.id and g.status = 'confirmed' group by sc.user_id having avg(sc.total) >= avg(c.total) / 2) x
      where rk = 1;
    perform private.season_honour(s.id, 'comeback', user_id, climb) from (
      select f.user_id, max(t.overall_position) - f.overall_position as climb,
        rank() over (order by max(t.overall_position) - f.overall_position desc, f.overall_position) rk
      from public.season_standings f
      cross join generate_series(2, v_played) n
      cross join lateral (select lt.overall_position from private.league_table(s.id, n) lt where lt.user_id = f.user_id) t
      where f.season_id = s.id group by f.user_id, f.overall_position) x
      where rk = 1 and climb >= 2;
  end if;
  perform private.activity(s.league_id, s.id, 'season_completed', null, jsonb_build_object('season', s.name));
  for r in select user_id, overall_position from public.season_standings where season_id = s.id loop
    perform private.notify(r.user_id, s.league_id, s.name || ' is over', 'You finished in position ' || r.overall_position || '.', '/seasons/' || s.id);
  end loop;
end $$;

-- Opens, reminds, closes and (where nothing is left to review) confirms gameweeks that are due.
create function private.process_season(p_season uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.seasons; gw record; r record; v_pending int;
begin
  select * into s from public.seasons where id = p_season;
  if s.status <> 'active' then return; end if;
  for gw in select * from public.gameweeks where season_id = s.id
      and ((status = 'scheduled' and starts_at <= private.clock())
        or (status = 'open' and (closes_at <= private.clock() or (reminded_at is null and deadline_at - interval '24 hours' <= private.clock())))
        or (status = 'closed' and not exists (select 1 from public.checkins c where c.gameweek_id = gameweeks.id and c.status <> 'approved'
              and (c.status <> 'reopened' or c.reopen_until > private.clock()))))
      order by number for update skip locked loop
    if gw.status = 'scheduled' then
      update public.gameweeks set status = 'open' where id = gw.id;
      perform private.activity(s.league_id, s.id, 'gameweek_open', null, jsonb_build_object('gameweek', gw.number));
      for r in select user_id from public.season_players where season_id = s.id and status = 'active' loop
        perform private.notify(r.user_id, s.league_id, 'Gameweek ' || gw.number || ' is open', 'Check in before the deadline.', '/check-in');
      end loop;
    end if;
    if gw.reminded_at is null and gw.deadline_at - interval '24 hours' <= private.clock() then
      update public.gameweeks set reminded_at = private.clock() where id = gw.id;
      if gw.deadline_at > private.clock() then
        for r in select sp.user_id from public.season_players sp where sp.season_id = s.id and sp.status = 'active'
            and not exists (select 1 from public.checkins c where c.gameweek_id = gw.id and c.user_id = sp.user_id) loop
          perform private.notify(r.user_id, s.league_id, 'Check-in closes soon', 'Gameweek ' || gw.number || ' closes within 24 hours.', '/check-in');
        end loop;
      end if;
    end if;
    if gw.closes_at <= private.clock() then
      update public.gameweeks set status = 'closed' where id = gw.id and status = 'open';
      if not private.finalise_gameweek(gw.id, null) and gw.status <> 'closed' then
        select count(*) into v_pending from public.checkins where gameweek_id = gw.id and status <> 'approved';
        if v_pending > 0 then
          perform private.notify_admins(s.league_id, 'Gameweek ' || gw.number || ' needs review',
            v_pending || ' check-in' || case when v_pending = 1 then '' else 's' end || ' to approve.', '/admin');
        end if;
      end if;
    end if;
  end loop;
end $$;

create function private.process_due() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from public.seasons where status = 'active' loop
    begin perform private.process_season(r.id);
    exception when others then raise warning 'season % failed: %', r.id, sqlerrm; end;
  end loop;
end $$;

-- Re-derives everything that depends on a gameweek after one of its scores was corrected.
create function private.recompute_gameweek(p_gameweek uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare gw public.gameweeks; v_next record; v_month int;
begin
  select * into gw from public.gameweeks where id = p_gameweek;
  if gw.status <> 'confirmed' then return; end if;
  perform private.settle_results(gw.id);
  for v_next in select * from public.gameweeks where season_id = gw.season_id and status = 'confirmed' and number between gw.number and gw.number + 2 order by number loop
    perform private.week_awards(v_next.id);
  end loop;
  v_month := (gw.number - 1) / 4 + 1;
  if exists (select 1 from public.awards where season_id = gw.season_id and scope = 'month' and month = v_month) then
    perform private.month_award(gw.season_id, v_month);
  end if;
  perform private.refresh_achievements(gw.season_id);
end $$;
