-- Fantasy Fitness League: tables, constraints and indexes.
-- Every write goes through the functions in later migrations; clients only ever get SELECT.

create schema if not exists private;
revoke all on schema private from public;

-- ───────────────────────────── People ─────────────────────────────
-- A profile outlives its login so historical results survive account deletion.
-- For real accounts id = auth.users.id. Demo players have no login at all.
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 200),
  avatar_path text,
  avatar_updated_at timestamptz,
  is_demo boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));

create table public.privacy_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  weight text not null default 'private' check (weight in ('private', 'admins', 'league')),
  measurements text not null default 'private' check (measurements in ('private', 'admins', 'league')),
  photos text not null default 'private' check (photos in ('private', 'admins', 'league')),
  stats text not null default 'admins' check (stats in ('private', 'admins', 'league')),
  updated_at timestamptz not null default now()
);

-- ───────────────────────────── Leagues ─────────────────────────────
create table public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 3 and 50),
  description text not null default '' check (char_length(description) <= 300),
  owner_id uuid not null references public.profiles (id),
  timezone text not null default 'Europe/London',
  requires_approval boolean not null default false,
  auto_approve boolean not null default false,
  is_demo boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index leagues_owner_idx on public.leagues (owner_id);
create unique index leagues_one_demo_per_owner on public.leagues (owner_id) where is_demo;

create table public.league_members (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  status text not null default 'active' check (status in ('pending', 'active', 'left', 'removed', 'rejected')),
  requested_at timestamptz not null default now(),
  joined_at timestamptz,
  ended_at timestamptz,
  unique (league_id, user_id)
);
create index league_members_user_idx on public.league_members (user_id, status);
create unique index league_members_one_owner on public.league_members (league_id) where role = 'owner';

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z2-9]{8}$'),
  created_by uuid not null references public.profiles (id),
  max_uses int check (max_uses between 1 and 500),
  uses int not null default 0,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index invitations_league_idx on public.invitations (league_id);

create table private.join_attempts (
  user_id uuid not null,
  attempted_at timestamptz not null default now()
);
create index join_attempts_idx on private.join_attempts (user_id, attempted_at);

-- Immutable: changing the scoring creates a new row, so old gameweeks keep theirs.
create table public.scoring_configs (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  goal_max numeric(4, 1) not null default 10 check (goal_max >= 0),
  goal_partial numeric(4, 1) not null default 5 check (goal_partial >= 0),
  workouts_max numeric(4, 1) not null default 4 check (workouts_max >= 0),
  nutrition_max numeric(4, 1) not null default 4 check (nutrition_max >= 0),
  checkin_max numeric(4, 1) not null default 2 check (checkin_max >= 0),
  total numeric(5, 1) generated always as (goal_max + workouts_max + nutrition_max + checkin_max) stored,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default clock_timestamp(),
  check (goal_partial <= goal_max),
  check (goal_max + workouts_max + nutrition_max + checkin_max between 1 and 100)
);
create index scoring_configs_league_idx on public.scoring_configs (league_id, created_at desc);

-- ───────────────────────────── Seasons ─────────────────────────────
create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  number int not null,
  name text not null check (char_length(btrim(name)) between 1 and 50),
  status text not null default 'setup' check (status in ('setup', 'active', 'completed', 'cancelled')),
  weeks int not null default 12 check (weeks between 2 and 52),
  start_date date not null,
  start_time time not null default '00:00',
  deadline_day int not null default 6 check (deadline_day between 0 and 6), -- days after the gameweek starts
  deadline_time time not null default '21:00',
  late_hours int not null default 0 check (late_hours between 0 and 72),
  review_weeks int not null default 4 check (review_weeks between 0 and 12),
  started_at timestamptz,
  ended_at timestamptz,
  archived_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (league_id, number)
);
create unique index seasons_one_live on public.seasons (league_id) where status in ('setup', 'active');

create table public.gameweeks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  number int not null check (number >= 1),
  starts_at timestamptz not null,
  deadline_at timestamptz not null,
  closes_at timestamptz not null, -- deadline plus the late window
  status text not null default 'scheduled'
    check (status in ('scheduled', 'open', 'closed', 'confirmed', 'cancelled')),
  scoring_config_id uuid not null references public.scoring_configs (id) deferrable initially deferred,
  reminded_at timestamptz,
  confirmed_at timestamptz,
  unique (season_id, number),
  check (deadline_at > starts_at),
  check (closes_at >= deadline_at)
);
create index gameweeks_due_idx on public.gameweeks (status, starts_at, closes_at);

create table public.season_players (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  category text not null check (category in ('cutting', 'bulking', 'maintenance')),
  status text not null default 'active' check (status in ('active', 'withdrawn')),
  joined_at timestamptz not null default now(),
  unique (season_id, user_id)
);
create index season_players_user_idx on public.season_players (user_id);

-- ───────────────────────────── Goals ─────────────────────────────
-- Versioned. Scores point at the version they used, so history cannot be rewritten.
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  version int not null,
  status text not null default 'active' check (status in ('active', 'pending', 'superseded', 'rejected')),
  effective_from int not null default 1, -- gameweek number this version starts counting from
  category text not null check (category in ('cutting', 'bulking', 'maintenance')),
  goal_type text not null check (goal_type in ('weight_change', 'weight_range', 'metric', 'habit')),
  objective text not null check (char_length(btrim(objective)) between 3 and 200),
  weekly_workouts int not null check (weekly_workouts between 1 and 10),
  nutrition_objective text not null check (char_length(btrim(nutrition_objective)) between 3 and 200),
  metric_name text check (char_length(metric_name) <= 40),
  metric_unit text check (char_length(metric_unit) <= 12),
  habit_full int check (habit_full between 1 and 100),
  habit_partial int check (habit_partial between 1 and 100),
  partial_pct int not null default 50 check (partial_pct between 25 and 90),
  change_pct numeric(6, 2), -- size of the goal relative to the start; safe for admins to see
  strength_targets jsonb not null default '[]',
  change_reason text,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (season_id, user_id, version)
);
create unique index goals_one_pending on public.goals (season_id, user_id) where status = 'pending';
create index goals_lookup_idx on public.goals (season_id, user_id, effective_from);

-- Body numbers live apart from the goal so that admins can read one without the other.
create table public.goal_private (
  goal_id uuid primary key references public.goals (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  start_weight numeric(5, 1) check (start_weight between 30 and 350),
  target_weight numeric(5, 1) check (target_weight between 30 and 350),
  range_min numeric(5, 1) check (range_min between 30 and 350),
  range_max numeric(5, 1) check (range_max between 30 and 350),
  metric_start numeric(8, 2) check (metric_start >= 0),
  metric_target numeric(8, 2) check (metric_target >= 0)
);

-- ───────────────────────────── Check-ins ─────────────────────────────
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  gameweek_id uuid not null references public.gameweeks (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  goal_id uuid not null references public.goals (id) deferrable initially deferred,
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'reopened')),
  workouts_planned int not null,
  workouts_done int not null check (workouts_done between 0 and 21),
  nutrition text not null check (nutrition in ('full', 'partial', 'none')),
  habit_count int check (habit_count between 0 and 200),
  goal_result text not null check (goal_result in ('full', 'partial', 'none')),
  goal_overridden boolean not null default false,
  goal_progress_pct numeric(6, 1),
  weight_change_pct numeric(6, 2),
  flags text[] not null default '{}',
  provisional jsonb not null default '{}',
  is_late boolean not null default false,
  version int not null default 1,
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  reopen_until timestamptz,
  reopen_requested_at timestamptz,
  reopen_reason text,
  unique (gameweek_id, user_id)
);
create index checkins_season_idx on public.checkins (season_id, status);
create index checkins_user_idx on public.checkins (user_id, submitted_at desc);

create table public.checkin_private (
  checkin_id uuid primary key references public.checkins (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  weight_kg numeric(5, 1) check (weight_kg between 30 and 350),
  metric_value numeric(8, 2) check (metric_value >= 0),
  measurements jsonb not null default '{}',
  notes text check (char_length(notes) <= 1000)
);
create index checkin_private_user_idx on public.checkin_private (user_id);

create table public.strength_logs (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  exercise text not null check (char_length(btrim(exercise)) between 2 and 40),
  weight_kg numeric(5, 1) not null check (weight_kg between 0 and 600),
  reps int not null check (reps between 1 and 100)
);
create index strength_logs_user_idx on public.strength_logs (user_id, exercise);
create index strength_logs_checkin_idx on public.strength_logs (checkin_id);

create table public.checkin_photos (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  path text not null unique,
  created_at timestamptz not null default now()
);
create index checkin_photos_user_idx on public.checkin_photos (user_id, created_at desc);

-- Every version of a submission, kept even after corrections.
create table public.checkin_revisions (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  version int not null,
  kind text not null check (kind in ('submitted', 'edited', 'corrected', 'reopened')),
  actor_id uuid references public.profiles (id),
  reason text,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);
create index checkin_revisions_idx on public.checkin_revisions (checkin_id, version);

create table public.checkin_revision_private (
  revision_id uuid primary key references public.checkin_revisions (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  snapshot jsonb not null
);
create index checkin_revision_private_user_idx on public.checkin_revision_private (user_id);

-- ───────────────────────────── Results ─────────────────────────────
create table public.scores (
  id uuid primary key default gen_random_uuid(),
  gameweek_id uuid not null references public.gameweeks (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  checkin_id uuid references public.checkins (id) on delete set null,
  scoring_config_id uuid not null references public.scoring_configs (id) deferrable initially deferred,
  goal_points numeric(4, 1) not null default 0,
  workout_points numeric(4, 1) not null default 0,
  nutrition_points numeric(4, 1) not null default 0,
  checkin_points numeric(4, 1) not null default 0,
  total numeric(5, 1) generated always as (goal_points + workout_points + nutrition_points + checkin_points) stored,
  submitted boolean not null default true,
  is_perfect boolean not null default false,
  confirmed_by uuid references public.profiles (id),
  confirmed_at timestamptz not null default now(),
  unique (gameweek_id, user_id)
);
create index scores_season_idx on public.scores (season_id, user_id);
create index scores_user_idx on public.scores (user_id);

create table public.fixtures (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  gameweek_id uuid not null references public.gameweeks (id) on delete cascade,
  home_id uuid not null references public.profiles (id),
  away_id uuid references public.profiles (id), -- null means a bye week
  check (home_id <> away_id),
  unique (gameweek_id, home_id),
  unique (gameweek_id, away_id)
);
create index fixtures_season_idx on public.fixtures (season_id);

create table public.fixture_results (
  fixture_id uuid primary key references public.fixtures (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  gameweek_id uuid not null references public.gameweeks (id) on delete cascade,
  home_points numeric(5, 1) not null,
  away_points numeric(5, 1),
  outcome text not null check (outcome in ('home', 'away', 'draw', 'bye')),
  confirmed_at timestamptz not null default now()
);
create index fixture_results_season_idx on public.fixture_results (season_id);

-- Frozen final table, written once when a season finishes.
create table public.season_standings (
  season_id uuid not null references public.seasons (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  category text not null,
  overall_position int not null,
  h2h_position int not null,
  fitness_points numeric(7, 1) not null,
  completed int not null,
  perfect int not null,
  won int not null,
  drawn int not null,
  lost int not null,
  points_for numeric(7, 1) not null,
  points_against numeric(7, 1) not null,
  league_points int not null,
  primary key (season_id, user_id)
);
create index season_standings_user_idx on public.season_standings (user_id);

-- ───────────────────────────── Cup ─────────────────────────────
create table public.cups (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 50),
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  start_gameweek int not null,
  rounds int not null,
  qualifiers int, -- null means everyone qualified
  winner_id uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create unique index cups_one_per_season on public.cups (season_id) where status <> 'cancelled';

create table public.cup_entries (
  cup_id uuid not null references public.cups (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  seed int not null,
  primary key (cup_id, user_id),
  unique (cup_id, seed)
);

create table public.cup_ties (
  id uuid primary key default gen_random_uuid(),
  cup_id uuid not null references public.cups (id) on delete cascade,
  round int not null,
  slot int not null,
  gameweek_id uuid not null references public.gameweeks (id) on delete cascade,
  home_id uuid references public.profiles (id),
  away_id uuid references public.profiles (id),
  home_points numeric(5, 1),
  away_points numeric(5, 1),
  winner_id uuid references public.profiles (id),
  decided_by text check (decided_by in ('points', 'goal', 'workouts', 'seed', 'bye')),
  unique (cup_id, round, slot)
);
create index cup_ties_gameweek_idx on public.cup_ties (gameweek_id);

-- ───────────────────────────── Honours ─────────────────────────────
create table public.achievements (
  code text primary key,
  name text not null,
  description text not null,
  tier text not null check (tier in ('bronze', 'silver', 'gold', 'trophy')),
  sort int not null default 0
);

create table public.player_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  code text not null references public.achievements (code),
  league_id uuid not null references public.leagues (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  gameweek_id uuid references public.gameweeks (id) on delete cascade,
  awarded_at timestamptz not null default now(),
  unique (user_id, season_id, code)
);
create index player_achievements_league_idx on public.player_achievements (league_id, awarded_at desc);

create table public.awards (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  gameweek_id uuid references public.gameweeks (id) on delete cascade,
  month int,
  scope text not null check (scope in ('week', 'month', 'season')),
  kind text not null,
  user_id uuid not null references public.profiles (id),
  value numeric(7, 1),
  created_at timestamptz not null default now()
);
create unique index awards_unique on public.awards
  (season_id, scope, kind, user_id, coalesce(gameweek_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(month, 0));
create index awards_user_idx on public.awards (user_id);

-- ───────────────────────────── Records ─────────────────────────────
create table public.audit_logs (
  id bigint generated always as identity primary key,
  league_id uuid not null references public.leagues (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  action text not null,
  subject_id uuid references public.profiles (id),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_league_idx on public.audit_logs (league_id, created_at desc);

create table public.activity_events (
  id bigint generated always as identity primary key,
  league_id uuid not null references public.leagues (id) on delete cascade,
  season_id uuid references public.seasons (id) on delete cascade,
  kind text not null,
  user_id uuid references public.profiles (id),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_events_league_idx on public.activity_events (league_id, created_at desc);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  league_id uuid references public.leagues (id) on delete cascade,
  title text not null,
  body text not null default '',
  href text not null default '/home',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

insert into public.achievements (code, name, description, tier, sort) values
  ('first_checkin', 'First Check-in', 'Submitted a first weekly check-in', 'bronze', 10),
  ('perfect_gameweek', 'Perfect Gameweek', 'Scored maximum points in a gameweek', 'silver', 20),
  ('five_checkins', 'Ever-Present', 'Five check-ins in a row', 'bronze', 30),
  ('three_wins', 'Hat-trick', 'Three head-to-head wins in a row', 'silver', 40),
  ('five_wins', 'Unstoppable', 'Five head-to-head wins in a row', 'gold', 50),
  ('iron_month', 'Iron Month', 'Every planned workout done four weeks running', 'silver', 60),
  ('goal_machine', 'Goal Machine', 'Personal goal fully achieved four weeks running', 'gold', 70),
  ('century', 'Century', 'Reached 100 fitness points in a season', 'silver', 80),
  ('most_improved', 'Most Improved', 'Biggest rise in average score across a season', 'gold', 90),
  ('consistency_champion', 'Consistency Champion', 'Steadiest performer across a season', 'gold', 100),
  ('comeback', 'Comeback of the Season', 'Biggest climb from a low point to the final table', 'gold', 110),
  ('cup_winner', 'Cup Winner', 'Won the knockout cup', 'trophy', 120),
  ('h2h_champion', 'Head-to-Head Champion', 'Most league points in a season', 'trophy', 130),
  ('season_champion', 'Season Champion', 'Most fitness points in a season', 'trophy', 140);
