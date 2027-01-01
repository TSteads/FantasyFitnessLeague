import type { Category, Goal, GoalType, Level } from './types';

export const pts = (n: number | null | undefined) => (n == null ? '–' : Number.isInteger(Number(n)) ? String(Number(n)) : Number(n).toFixed(1));
export const signed = (n: number) => (n > 0 ? `+${pts(n)}` : n < 0 ? `−${pts(Math.abs(n))}` : '0');
export const ordinal = (n: number) => {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const categoryName: Record<Category, string> = { cutting: 'Cutting', bulking: 'Bulking', maintenance: 'Maintenance' };
export const levelName: Record<Level, string> = { full: 'Fully achieved', partial: 'Partly achieved', none: 'Not achieved' };
export const goalTypeName: Record<GoalType, string> = {
  weight_change: 'Target weight', weight_range: 'Weight range', metric: 'Strength or measurement', habit: 'Weekly count',
};
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const make = (options: Intl.DateTimeFormatOptions) => (iso: string, timeZone = 'Europe/London') =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone }).format(new Date(iso));
export const date = make({ day: 'numeric', month: 'short' });
export const longDate = make({ day: 'numeric', month: 'long', year: 'numeric' });
export const dateTime = make({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function ago(iso: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 43_200) return `${Math.floor(minutes / 1440)}d ago`;
  return date(iso);
}

// What counts as full and partial each week, in the player's own terms.
export function goalRule(g: Pick<Goal, 'goal_type' | 'habit_full' | 'habit_partial' | 'metric_name' | 'metric_unit' | 'partial_pct'>) {
  switch (g.goal_type) {
    case 'habit': return { full: `${g.habit_full} or more ${g.metric_name?.toLowerCase()} in the week`, partial: `${g.habit_partial} or more` };
    case 'weight_range': return { full: 'Weigh-in inside your agreed range', partial: 'Within 1% of the range' };
    case 'weight_change': return { full: 'On your planned path, allowing for normal fluctuation', partial: `At least ${g.partial_pct}% of the planned change so far` };
    default: return { full: `${g.metric_name} on your planned path`, partial: `At least ${g.partial_pct}% of the planned change so far` };
  }
}

export const flagText: Record<string, string> = {
  no_measurement: 'No measurement for the goal, so it scored 0',
  rapid_change: 'Weight changed by more than 2% in a week, so the goal is capped at partial',
  beyond_goal: 'Well past the target weight, so the goal is capped at partial',
};
export const awardName: Record<string, string> = {
  highest_scorer: 'Highest scorer', perfect_week: 'Perfect week', biggest_improvement: 'Biggest improvement', best_comeback: 'Best comeback',
  most_consistent: 'Most consistent', player_of_the_month: 'Player of the Month', season_champion: 'Season Champion', h2h_champion: 'Head-to-Head Champion',
  cup_winner: 'Cup Winner', most_improved: 'Most Improved', consistency_champion: 'Consistency Champion', comeback: 'Comeback of the Season',
};
export const awardDetail = (kind: string, value: number | null) => {
  if (value == null) return '';
  switch (kind) {
    case 'biggest_improvement': return `${signed(value)} on last week`;
    case 'best_comeback': return `Won by ${pts(value)} after a defeat`;
    case 'most_consistent': return `${pts(value)} average over three weeks`;
    case 'player_of_the_month': return `Rating ${pts(value)}`;
    case 'h2h_champion': return `${pts(value)} league points`;
    case 'most_improved': return `${signed(value)} points a week in the second half`;
    case 'consistency_champion': return `${pts(value)} points a week`;
    case 'comeback': return `Climbed ${plural(value, 'place')}`;
    default: return `${pts(value)} points`;
  }
};
