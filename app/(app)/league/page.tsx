import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { StandingsTable, Tiebreaks } from '@/components/standings';
import { TableChoice } from '@/components/table-choice';
import { Card, CategoryTag, Empty } from '@/components/ui';
import { getLeague, getScoring, getStandings, rows } from '@/lib/data';
import { categoryName, plural, pts } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Category } from '@/lib/types';

export const metadata: Metadata = { title: 'League tables' };

export default async function LeaguePage({ searchParams }: { searchParams: Promise<{ table?: string }> }) {
  const ctx = await getLeague();
  const kind = ((await searchParams).table ?? (await cookies()).get('ffl_table')?.value) === 'h2h' ? 'h2h' : 'overall';
  const { season } = ctx;
  if (!season) return <Card><Empty title="No season yet" action={ctx.isAdmin && <Link href="/admin/season" className="btn btn-primary">Create a season</Link>}>{ctx.isAdmin ? 'Create a season so players can set their goals.' : 'An administrator needs to create one. You will get a notification.'}</Empty></Card>;
  if (season.status === 'setup') return <Card title={`Entered for ${season.name}`}>{ctx.players.length ? <ul>{ctx.players.map((p) => <li key={p.user_id} className="flex justify-between gap-3 border-t border-line py-3 first:border-0"><span>{ctx.people[p.user_id]?.display_name}</span><CategoryTag category={p.category} /></li>)}</ul> : <Empty title="Nobody has entered yet" action={<Link href="/goals" className="btn btn-primary">Set your goal</Link>}>Setting a goal enters you into the season.</Empty>}</Card>;
  const db = await createClient();
  const [table, scoring, battle] = await Promise.all([
    getStandings(season.id), getScoring((ctx.lastWeek ?? ctx.gameweeks[0]).scoring_config_id),
    rows<{ category: Category; players: number; average: number; weeks_won: number }>(db.rpc('category_battle', { p_season: season.id })),
  ]);
  return (
    <>
      <TableChoice kind={kind} />
      <section className="card overflow-hidden pb-1"><StandingsTable rows={table} people={ctx.people} kind={kind} me={ctx.subjectId} max={scoring?.total ?? 20} /></section>
      <Tiebreaks rows={table} people={ctx.people} kind={kind} />
      {scoring && <details className="card mt-6 max-w-prose"><summary className="px-4 py-3.5 font-medium sm:px-5">How points work</summary>
        <div className="grid gap-3 border-t border-line px-4 py-4 text-soft sm:px-5">
          <p>Each gameweek is worth {pts(scoring.total)} points, whatever your goal is:</p>
          <ul className="grid gap-1.5">{([['Personal goal', scoring.goal_max, `on plan, or ${pts(scoring.goal_partial)} when partly there`], ['Workouts', scoring.workouts_max, 'shared out by how many you planned and did'], ['Nutrition', scoring.nutrition_max, 'half for “mostly”'], ['On time', scoring.checkin_max, 'for checking in before the deadline']] as const).filter(([, max]) => max > 0).map(([name, max, how]) => <li key={name} className="flex gap-3"><span className="num w-8 shrink-0 text-right text-lg text-ink">{pts(max)}</span><span><span className="text-ink">{name}</span>, {how}</span></li>)}</ul>
          <p>You also play one opponent each gameweek. Score more than they do and take 3 league points, or 1 for a draw.</p>
        </div></details>}
      {battle.length > 1 && (
        <Card title="Category battle" className="mt-8">
          <p className="mb-4 text-mute">Average points per player each gameweek, so team size makes no difference. It does not affect either table.</p>
          <ul className="grid gap-3 sm:grid-cols-3">{battle.map((b, i) => (
            <li key={b.category} className={`rounded-xl border p-4 ${i === 0 ? 'border-lime/60' : 'border-line'}`}><p className="font-semibold">{categoryName[b.category]}</p><p className="num mt-2 text-4xl">{pts(b.average)}</p><p className="mt-2 text-sm text-mute">{plural(b.players, 'player')}, best in {plural(b.weeks_won, 'gameweek')}</p></li>))}</ul>
        </Card>
      )}
    </>
  );
}
