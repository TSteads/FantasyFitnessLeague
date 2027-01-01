import type { Metadata } from 'next';
import Link from 'next/link';
import { StandingsTable, Tiebreaks } from '@/components/standings';
import { Card, CategoryTag, Empty } from '@/components/ui';
import { getLeague, getScoring, getStandings, rows } from '@/lib/data';
import { categoryName, plural, pts } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Category } from '@/lib/types';

export const metadata: Metadata = { title: 'League tables' };

export default async function LeaguePage({ searchParams }: { searchParams: Promise<{ table?: string }> }) {
  const ctx = await getLeague();
  const kind = (await searchParams).table === 'h2h' ? 'h2h' : 'overall';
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
      <div className="mb-4 inline-flex rounded-lg border border-line bg-panel p-1" role="group" aria-label="Choose a table">
        {([['overall', 'Fitness points'], ['h2h', 'Head-to-head']] as const).map(([id, label]) => <Link key={id} href={id === 'overall' ? '/league' : '/league?table=h2h'} aria-current={kind === id ? 'page' : undefined} className={`rounded-md px-4 py-2 text-[15px] font-semibold ${kind === id ? 'bg-raised text-ink' : 'text-mute hover:text-ink'}`}>{label}</Link>)}
      </div>
      <section className="card overflow-hidden pb-1"><StandingsTable rows={table} people={ctx.people} kind={kind} me={ctx.subjectId} max={scoring?.total ?? 20} /></section>
      <Tiebreaks rows={table} people={ctx.people} kind={kind} />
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
