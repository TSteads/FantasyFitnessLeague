import type { Metadata } from 'next';
import { Card, Empty } from '@/components/ui';
import { requireAdmin, rows } from '@/lib/data';
import { dateTime } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Log' };
type Entry = { id: number; actor_id: string | null; subject_id: string | null; action: string; detail: Record<string, unknown>; created_at: string };

const say = (e: Entry, subject: string) => {
  const d = e.detail as Record<string, string | number | boolean | undefined>;
  const text: Record<string, string> = {
    league_created: 'created the league', league_updated: 'changed the league settings', league_archived: 'archived the league', league_restored: 'restored the league',
    invitation_created: 'created an invitation', invitation_revoked: 'revoked an invitation', member_approved: `let ${subject} in`, member_rejected: `turned down ${subject}`,
    member_removed: `removed ${subject}`, member_left: `${subject} left the league`, role_changed: `made ${subject} ${d.role === 'admin' ? 'an administrator' : 'a member'}`, ownership_transferred: `handed the league to ${subject}`,
    scoring_changed: `set scoring to ${d.goal} goal, ${d.workouts} workouts, ${d.nutrition} nutrition, ${d.checkin} check-in`, season_created: `created ${d.season}`, season_updated: `changed ${d.season}`,
    season_started: `started ${d.season}`, season_ended: `ended ${d.season} early`, season_cancelled: `deleted ${d.season}`, season_archived: `archived ${d.season}`, season_unarchived: `restored ${d.season}`,
    fixtures_generated: 'generated the fixtures', cup_created: `drew the ${d.cup}`, cup_cancelled: `cancelled the ${d.cup}`,
    goal_set: 'set a goal', goal_changed: `changed their goal from gameweek ${d.from_gameweek}`, goal_change_requested: 'asked to change their goal', goal_change_approved: `approved ${subject}'s goal change`, goal_change_rejected: `declined ${subject}'s goal change`,
    checkin_approved: `approved ${d.own ? 'their own' : `${subject}'s`} gameweek ${d.gameweek} check-in (${d.points} points)`, checkin_corrected: `corrected ${subject}'s gameweek ${d.gameweek} score from ${d.from} to ${d.to}`, checkin_reopened: `reopened ${subject}'s gameweek ${d.gameweek} check-in for ${d.hours} hours`,
  };
  return text[e.action] ?? e.action.replaceAll('_', ' ');
};

export default async function Log() {
  const { league, people } = await requireAdmin();
  const db = await createClient();
  const log = await rows<Entry>(db.from('audit_logs').select('*').eq('league_id', league.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(150));
  const name = (id: string | null) => (id ? (people[id]?.display_name ?? 'A former member') : 'The league');
  return (
    <Card title="Everything administrators and players changed" flush>
      {log.length ? <ul>{log.map((e) => (
        <li key={e.id} className="flex flex-col gap-x-4 border-t border-line px-4 py-3 sm:flex-row sm:px-5"><time className="w-44 shrink-0 text-sm leading-6 text-mute" dateTime={e.created_at}>{dateTime(e.created_at, league.timezone)}</time>
          <p className="min-w-0">{e.action !== 'member_left' && <strong className="font-semibold">{name(e.actor_id)} </strong>}{say(e, name(e.subject_id))}{typeof e.detail.reason === 'string' && e.detail.reason && <span className="text-mute">. “{e.detail.reason}”</span>}</p></li>))}</ul>
        : <div className="px-5"><Empty title="Nothing logged yet" /></div>}
    </Card>
  );
}
