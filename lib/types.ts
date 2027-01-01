export type Category = 'cutting' | 'bulking' | 'maintenance';
export type GoalType = 'weight_change' | 'weight_range' | 'metric' | 'habit';
export type Level = 'full' | 'partial' | 'none';
export type Role = 'owner' | 'admin' | 'member';
export type Visibility = 'private' | 'admins' | 'league';

export type Profile = {
  id: string; username: string; display_name: string; bio: string;
  avatar_path: string | null; avatar_updated_at: string | null; is_demo: boolean; deleted_at: string | null;
};
export type Privacy = { weight: Visibility; measurements: Visibility; photos: Visibility; stats: Visibility };
export type League = {
  id: string; name: string; description: string; owner_id: string; timezone: string;
  requires_approval: boolean; auto_approve: boolean; is_demo: boolean; archived_at: string | null; created_at: string;
};
export type Member = {
  id: string; league_id: string; user_id: string; role: Role; status: 'pending' | 'active' | 'left' | 'removed' | 'rejected';
  requested_at: string; joined_at: string | null;
};
export type Season = {
  id: string; league_id: string; number: number; name: string; status: 'setup' | 'active' | 'completed' | 'cancelled';
  weeks: number; start_date: string; start_time: string; deadline_day: number; deadline_time: string;
  late_hours: number; review_weeks: number; archived_at: string | null; ended_at: string | null;
};
export type Gameweek = {
  id: string; season_id: string; number: number; starts_at: string; deadline_at: string; closes_at: string;
  status: 'scheduled' | 'open' | 'closed' | 'confirmed' | 'cancelled'; scoring_config_id: string;
};
export type Scoring = { id: string; goal_max: number; goal_partial: number; workouts_max: number; nutrition_max: number; checkin_max: number; total: number };
export type SeasonPlayer = { season_id: string; user_id: string; category: Category; status: 'active' | 'withdrawn' };
export type StrengthTarget = { exercise: string; target_kg: number };
export type Goal = {
  id: string; season_id: string; user_id: string; version: number; status: 'active' | 'pending' | 'superseded' | 'rejected';
  effective_from: number; category: Category; goal_type: GoalType; objective: string; weekly_workouts: number; nutrition_objective: string;
  metric_name: string | null; metric_unit: string | null; habit_full: number | null; habit_partial: number | null; partial_pct: number;
  change_pct: number | null; strength_targets: StrengthTarget[]; change_reason: string | null; created_at: string;
};
export type GoalPrivate = {
  goal_id: string; start_weight: number | null; target_weight: number | null; range_min: number | null; range_max: number | null;
  metric_start: number | null; metric_target: number | null;
};
export type Points = { goal: number; workouts: number; nutrition: number; checkin: number; total: number; max: number };
export type Checkin = {
  id: string; gameweek_id: string; season_id: string; user_id: string; goal_id: string; status: 'submitted' | 'approved' | 'reopened';
  workouts_planned: number; workouts_done: number; nutrition: Level; habit_count: number | null; goal_result: Level; goal_overridden: boolean;
  goal_progress_pct: number | null; weight_change_pct: number | null; flags: string[]; provisional: Points; is_late: boolean; version: number;
  submitted_at: string; reviewed_at: string | null; reopen_until: string | null; reopen_requested_at: string | null; reopen_reason: string | null;
};
export type Measurements = Partial<Record<'waist' | 'chest' | 'hips' | 'arm' | 'thigh', number>>;
export type CheckinPrivate = { checkin_id: string; weight_kg: number | null; metric_value: number | null; measurements: Measurements; notes: string | null };
export type StrengthLog = { checkin_id: string; exercise: string; weight_kg: number; reps: number };
export type Score = {
  id: string; gameweek_id: string; season_id: string; user_id: string; goal_points: number; workout_points: number; nutrition_points: number;
  checkin_points: number; total: number; submitted: boolean; is_perfect: boolean;
};
export type Standing = {
  user_id: string; category: Category; player_status: 'active' | 'withdrawn'; fitness_points: number; completed: number; perfect: number;
  played: number; won: number; drawn: number; lost: number; points_for: number; points_against: number; points_difference: number;
  league_points: number; h2h_record: number; overall_position: number; h2h_position: number; previous_overall: number | null;
  previous_h2h: number | null; last_points: number | null; points_form: number[] | null; result_form: ('W' | 'D' | 'L' | 'B')[] | null;
};
export type FinalStanding = {
  season_id: string; user_id: string; category: Category; overall_position: number; h2h_position: number; fitness_points: number; completed: number;
  perfect: number; won: number; drawn: number; lost: number; points_for: number; points_against: number; league_points: number;
};
export type Fixture = { id: string; season_id: string; gameweek_id: string; home_id: string; away_id: string | null };
export type FixtureResult = { fixture_id: string; home_points: number; away_points: number | null; outcome: 'home' | 'away' | 'draw' | 'bye' };
export type Cup = { id: string; season_id: string; name: string; status: 'active' | 'completed' | 'cancelled'; start_gameweek: number; rounds: number; qualifiers: number | null; winner_id: string | null };
export type CupTie = {
  id: string; cup_id: string; round: number; slot: number; home_id: string | null; away_id: string | null; home_points: number | null;
  away_points: number | null; winner_id: string | null; decided_by: 'points' | 'goal' | 'workouts' | 'seed' | 'bye' | null;
};
export type Achievement = { code: string; name: string; description: string; tier: 'bronze' | 'silver' | 'gold' | 'trophy'; sort: number };
export type PlayerAchievement = { id: string; user_id: string; code: string; league_id: string; season_id: string; awarded_at: string };
export type Award = {
  id: string; season_id: string; gameweek_id: string | null; month: number | null; scope: 'week' | 'month' | 'season'; kind: string;
  user_id: string; value: number | null; created_at: string;
};
export type Activity = { id: number; kind: string; user_id: string | null; season_id: string | null; detail: Record<string, string | number>; created_at: string };
export type Notification = { id: number; title: string; body: string; href: string; read_at: string | null; created_at: string; league_id: string | null };
export type Progress = {
  can: { weight: boolean; measurements: boolean; photos: boolean; stats: boolean };
  goal: (Pick<Goal, 'objective' | 'goal_type' | 'category' | 'weekly_workouts' | 'nutrition_objective' | 'metric_name' | 'metric_unit' | 'habit_full' | 'strength_targets'>) | null;
  weight_goal: { start: number | null; target: number | null; min: number | null; max: number | null } | null;
  weeks: {
    season_id: string; season: string; gameweek: number; date: string; weight: number | null; measurements: Measurements | null; metric: number | null;
    workouts_done: number | null; workouts_planned: number | null; goal_progress: number | null;
  }[];
  strength: { exercise: string; weight_kg: number; reps: number; gameweek: number; date: string }[] | null;
  photos: { id: string; date: string }[] | null;
};
export type People = Record<string, Profile>;
