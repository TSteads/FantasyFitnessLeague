import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Bracket } from '@/components/bracket';
import { Avatar } from '@/components/kit';
import { Badge } from '@/components/trophy';
import { Card, CategoryTag, PageHead } from '@/components/ui';
import { getFixtures, getLeague, getSeason, rows } from '@/lib/data';
import { awardDetail, awardName, longDate, pts } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Award, Cup, CupTie, FinalStanding } from '@/lib/types';

const ORDER = ['season_champion', 'h2h_champion', 'cup_winner', 'most_improved', 'consistency_champion', 'comeback'];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: (await getLeague()).seasons.find((s) => s.id === id)?.name ?? 'Season' };
}

export default async function SeasonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getLeague();
  if (!ctx.seasons.some((s) => s.id === id && s.status === 'completed')) notFound();
  const db = await createClient();
  const [detail, table, awards, cups, fixtures] = await Promise.all([
    getSeason(id), rows<FinalStanding>(db.from('season_standings').select('*').eq('season_id', id)), rows<Award>(db.from('awards').select('*').eq('season_id', id).in('scope', ['season', 'month'])), rows<Cup>(db.from('cups').select('*').eq('season_id', id).eq('status', 'completed')), getFixtures(id),
  ]);
  const { season, gameweeks } = detail!;
  const { people } = ctx;
  const ties = cups[0] ? await rows<CupTie>(db.from('cup_ties').select('*').eq('cup_id', cups[0].id)) : [];
  const honours = ORDER.flatMap((kind) => { const list = awards.filter((a) => a.kind === kind); return list.length ? [{ kind, list }] : []; });
  const months = awards.filter((a) => a.scope === 'month').sort((a, b) => a.month! - b.month!);
  const finalTable = (kind: 'overall' | 'h2h') => {
    const pos = (s: FinalStanding) => (kind === 'overall' ? s.overall_position : s.h2h_position);
    return <ol>{[...table].sort((a, b) => pos(a) - pos(b)).map((s) => <li key={s.user_id}><Link href={`/players/${s.user_id}`} className={`flex items-center gap-3 border-t border-line px-4 py-2.5 hover:bg-raised/50 sm:px-5 ${s.user_id === ctx.subjectId ? 'bg-lime/6' : ''}`}><span className="num w-6 text-xl">{pos(s)}</span><Avatar person={people[s.user_id]} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{people[s.user_id]?.display_name ?? 'Former player'}</span><CategoryTag category={s.category} /></span><span className="text-right"><span className="num text-2xl">{kind === 'overall' ? pts(s.fitness_points) : s.league_points}</span><span className="block text-sm text-mute">{kind === 'overall' ? `${s.completed} played` : `${s.won}–${s.drawn}–${s.lost}`}</span></span></Link></li>)}</ol>;
  };
  return (
    <>
      <PageHead title={season.name} sub={season.ended_at && `Ended ${longDate(season.ended_at, ctx.league.timezone)}`}><Link href="/league/history" className="btn btn-plain">All seasons</Link><Link href={`/stats?season=${id}`} className="btn btn-plain">Statistics</Link></PageHead>
      <ul className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{honours.map(({ kind, list }) => <li key={kind} className="card flex items-center gap-4 p-4"><Badge code={kind} tier={['season_champion', 'h2h_champion', 'cup_winner'].includes(kind) ? 'trophy' : 'gold'} size="size-16" /><div className="min-w-0"><p className="text-sm text-mute">{awardName[kind]}</p><p className="mt-1 font-display text-2xl font-semibold leading-tight">{list.map((a) => people[a.user_id]?.display_name ?? 'Former player').join(' and ')}</p><p className="mt-0.5 text-sm text-mute">{awardDetail(kind, list[0].value)}</p></div></li>)}</ul>
      <div className="mb-8 grid items-start gap-5 lg:grid-cols-2"><Card title="Fitness points" flush>{finalTable('overall')}</Card><Card title="Head-to-head" flush>{finalTable('h2h')}</Card></div>
      {cups[0] && <section className="mb-8"><h2 className="mb-5 text-3xl">{cups[0].name}</h2><Bracket cup={cups[0]} ties={ties} people={people} me={ctx.subjectId} /></section>}
      <div className="grid items-start gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Results" flush>{gameweeks.filter((g) => g.status === 'confirmed').map((g) => (
          <details key={g.id} className="border-t border-line"><summary className="px-4 py-3 font-medium hover:bg-raised/50 sm:px-5">Gameweek {g.number}</summary>
            <ul className="pb-3">{fixtures.filter((f) => f.gameweek_id === g.id).map((f) => <li key={f.id} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-1.5 sm:px-5"><span className={`truncate text-right ${f.result?.outcome === 'home' ? 'font-semibold' : 'text-soft'}`}>{people[f.home_id]?.display_name}</span><span className="num min-w-20 text-center text-lg">{f.away_id ? `${pts(f.result?.home_points)} – ${pts(f.result?.away_points)}` : pts(f.result?.home_points)}</span><span className={`truncate ${f.result?.outcome === 'away' ? 'font-semibold' : 'text-soft'}`}>{f.away_id ? people[f.away_id]?.display_name : 'Bye'}</span></li>)}</ul></details>))}</Card>
        <Card title="Player of the Month" flush><ul>{months.map((a) => <li key={a.id} className="flex items-center gap-3 border-t border-line px-4 py-3 sm:px-5"><Avatar person={people[a.user_id]} /><span><span className="block font-semibold">{people[a.user_id]?.display_name}</span><span className="text-sm text-mute">Month {a.month}. {awardDetail(a.kind, a.value)}</span></span></li>)}</ul></Card>
      </div>
    </>
  );
}
