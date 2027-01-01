import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, Empty, PageHead } from '@/components/ui';
import { getLeague, rows } from '@/lib/data';
import { ago, dateTime, flagText, levelName, plural, pts } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Checkin, CheckinPrivate, Gameweek, Level, Season, StrengthLog } from '@/lib/types';

export const metadata: Metadata = { title: 'Past check-ins' };
type Revision = { id: string; checkin_id: string; version: number; kind: string; actor_id: string | null; reason: string | null; snapshot: { workouts_done: number; nutrition: Level; goal_result: Level; points: { total: number } }; created_at: string };

export default async function History() {
  const ctx = await getLeague();
  const db = await createClient();
  const seasonIds = ctx.seasons.map((s) => s.id);
  const list = seasonIds.length ? await rows<Checkin>(db.from('checkins').select('*').eq('user_id', ctx.subjectId).in('season_id', seasonIds).order('submitted_at', { ascending: false })) : [];
  const ids = list.map((c) => c.id);
  const [weeks, revisions, bodies, lifts] = ids.length ? await Promise.all([
    rows<Gameweek>(db.from('gameweeks').select('*').in('season_id', seasonIds)),
    rows<Revision>(db.from('checkin_revisions').select('*').in('checkin_id', ids).order('created_at')),
    rows<CheckinPrivate>(db.from('checkin_private').select('*').in('checkin_id', ids)),
    rows<StrengthLog>(db.from('strength_logs').select('*').in('checkin_id', ids)),
  ]) : [[], [], [], []];
  const seasonOf = (id: string): Season | undefined => ctx.seasons.find((s) => s.id === id);
  const KIND: Record<string, string> = { submitted: 'Submitted', edited: 'Edited', corrected: 'Corrected', reopened: 'Reopened' };
  return (
    <div className="max-w-3xl">
      <PageHead title="Past check-ins" sub={ctx.league.is_demo ? ctx.subject.display_name : undefined}><Link href="/check-in" className="btn btn-plain">This gameweek</Link></PageHead>
      {!list.length && <Card><Empty title="No check-ins yet">Each one you submit is kept here, with every change made to it.</Empty></Card>}
      <div className="grid grid-cols-1 gap-3">
        {list.map((c) => {
          const week = weeks.find((w) => w.id === c.gameweek_id);
          const body = bodies.find((b) => b.checkin_id === c.id);
          const own = lifts.filter((l) => l.checkin_id === c.id);
          const changes = revisions.filter((r) => r.checkin_id === c.id);
          return (
            <details key={c.id} className="card group">
              <summary className="flex list-none items-center gap-4 px-4 py-4 sm:px-5 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1"><span className="block font-semibold">Gameweek {week?.number}</span><span className="block truncate text-sm text-mute">{seasonOf(c.season_id)?.name}, {c.status === 'approved' ? 'approved' : c.status === 'reopened' ? 'reopened' : 'awaiting review'}{c.is_late && ', late'}</span></span>
                <span className="num text-3xl">{pts(c.provisional.total)}<span className="text-base text-mute"> / {pts(c.provisional.max)}</span></span>
              </summary>
              <div className="border-t border-line px-4 py-4 sm:px-5">
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  <div><dt className="text-sm text-mute">Personal goal</dt><dd>{levelName[c.goal_result]}, {pts(c.provisional.goal)} points</dd></div>
                  <div><dt className="text-sm text-mute">Workouts</dt><dd>{c.workouts_done} of {c.workouts_planned}, {pts(c.provisional.workouts)} points</dd></div>
                  <div><dt className="text-sm text-mute">Nutrition</dt><dd>{levelName[c.nutrition]}, {pts(c.provisional.nutrition)} points</dd></div>
                  <div><dt className="text-sm text-mute">Submitted</dt><dd>{dateTime(c.submitted_at, ctx.league.timezone)}, {pts(c.provisional.checkin)} points</dd></div>
                  {body?.weight_kg && <div><dt className="text-sm text-mute">Weight</dt><dd>{body.weight_kg} kg</dd></div>}
                  {own.length > 0 && <div><dt className="text-sm text-mute">Lifts</dt><dd>{own.map((l) => `${l.exercise} ${l.weight_kg} kg × ${l.reps}`).join(', ')}</dd></div>}
                </dl>
                {body?.notes && <p className="mt-4 whitespace-pre-line rounded-lg bg-panel px-3 py-2.5 text-soft">{body.notes}</p>}
                {c.flags.map((f) => <p key={f} className="mt-3 text-warn">{flagText[f]}.</p>)}
                {changes.length > 1 && <><h3 className="mb-2 mt-5 text-lg">{plural(changes.length, 'version')}</h3>
                  <ul className="grid gap-1.5 text-sm text-soft">{changes.map((r) => <li key={r.id}>{KIND[r.kind]}{r.actor_id && r.actor_id !== c.user_id && ` by ${ctx.people[r.actor_id]?.display_name ?? 'an administrator'}`} {ago(r.created_at, ctx.nowMs)}, {pts(r.snapshot.points?.total)} points{r.reason && `. “${r.reason}”`}</li>)}</ul></>}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
