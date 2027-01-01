import { ago, pts } from '@/lib/format';
import type { Activity, People } from '@/lib/types';
import { Avatar } from './kit';
import { Logo } from './trophy';

function sentence(e: Activity, name: string): string {
  const d = e.detail;
  switch (e.kind) {
    case 'league_created': return `${name} created the league`;
    case 'member_joined': return `${name} joined the league`;
    case 'season_created': return `${d.season} is open. Set your goal to enter`;
    case 'season_started': return `${d.season} has started`;
    case 'season_completed': return `${d.season} is complete`;
    case 'season_cancelled': return `${d.season} ended without results`;
    case 'gameweek_open': return `Gameweek ${d.gameweek} is open`;
    case 'results_confirmed': return `Gameweek ${d.gameweek} results are confirmed`;
    case 'weekly_winner': return `${name} top scored in gameweek ${d.gameweek} with ${pts(Number(d.points))}`;
    case 'player_of_the_month': return `${name} is Player of the Month`;
    case 'achievement': return `${name} unlocked ${d.name}`;
    case 'cup_drawn': return `The ${d.cup} has been drawn`;
    case 'cup_won': return `${name} won the ${d.cup}`;
    default: return e.kind.replaceAll('_', ' ');
  }
}
export const ActivityList = ({ events, people, now }: { events: Activity[]; people: People; now: number }) => (
  <ul className="grid gap-3.5">{events.map((e) => (
    <li key={e.id} className="flex items-start gap-3">{e.user_id ? <Avatar person={people[e.user_id]} size="xs" /> : <span className="grid size-7 shrink-0 place-items-center rounded-md bg-raised"><Logo className="size-4" /></span>}
      <p className="min-w-0 flex-1 leading-snug">{sentence(e, people[e.user_id ?? '']?.display_name ?? 'A former player')}<time className="mt-0.5 block text-sm text-mute" dateTime={e.created_at}>{ago(e.created_at, now)}</time></p></li>))}</ul>
);
