import type { Metadata } from 'next';
import Link from 'next/link';
import { PointsChart, RaceChart } from '@/components/charts';
import { ProgressCharts } from '@/components/progress-charts';
import { Card, Empty, Figure, PageHead } from '@/components/ui';
import { getFixtures, getLeague, getProgress, getScores, getScoring, getSeason, getStandings } from '@/lib/data';
import { plural, pts, signed } from '@/lib/format';

export const metadata: Metadata = { title: 'Statistics' };

export default async function Stats({ searchParams }: { searchParams: Promise<{ season?: string }> }) {
  const ctx = await getLeague();
  const { subjectId, people } = ctx;
  const played = ctx.seasons.filter((s) => s.status === 'active' || s.status === 'completed');
  const wanted = (await searchParams).season;
  const season = played.find((s) => s.id === wanted) ?? played[0];
  const head = (
    <PageHead title="Statistics" sub={ctx.league.is_demo ? ctx.subject.display_name : undefined}>
      {played.length > 1 && <nav aria-label="Season" className="flex flex-wrap gap-1.5">{played.slice(0, 6).map((s) => <Link key={s.id} href={`/stats?season=${s.id}`} aria-current={s.id === season?.id ? 'page' : undefined} className={`btn btn-sm ${s.id === season?.id ? 'bg-raised text-ink' : 'btn-quiet'}`}>{s.name}</Link>)}</nav>}
    </PageHead>
  );
  if (!season) return <>{head}<Card><Empty title="No statistics yet">They build up from the first confirmed gameweek.</Empty></Card></>;
  const [detail, scores, progress, table, fixtures] = await Promise.all([getSeason(season.id), getScores(season.id), getProgress(subjectId, season.id), getStandings(season.id), getFixtures(season.id)]);
  const weeks = detail!.gameweeks.filter((g) => g.status === 'confirmed');
  if (!weeks.length) return <>{head}<Card><Empty title="Waiting for the first results">Charts appear when gameweek 1 is confirmed.</Empty></Card></>;
  const scoring = (await getScoring(weeks.at(-1)!.scoring_config_id))!;
  const at = (gw: string, user: string) => scores.find((s) => s.gameweek_id === gw && s.user_id === user);
  const mine = weeks.flatMap((g) => { const s = at(g.id, subjectId); const all = scores.filter((x) => x.gameweek_id === g.id && x.submitted);
    return s ? [{ gw: g.number, goal: s.goal_points, workouts: s.workout_points, nutrition: s.nutrition_points, checkin: s.checkin_points, total: s.total, average: all.length ? Number((all.reduce((n, x) => n + x.total, 0) / all.length).toFixed(1)) : 0 }] : []; });
  const players = detail!.players.map((p) => ({ id: p.user_id, name: people[p.user_id]?.display_name ?? 'Former player' }));
  const sum: Record<string, number> = {};
  const race = weeks.map((g) => ({ gw: g.number, ...Object.fromEntries(players.map((p) => [p.id, (sum[p.id] = Math.round(((sum[p.id] ?? 0) + (at(g.id, p.id)?.total ?? 0)) * 10) / 10)])) }));
  const row = table.find((r) => r.user_id === subjectId);
  const avg = mine.length ? mine.reduce((n, m) => n + m.total, 0) / mine.length : 0;
  const league = mine.length ? mine.reduce((n, m) => n + m.average, 0) / mine.length : 0;
  const best = [...mine].sort((a, b) => b.total - a.total)[0];
  const logged = progress.weeks.filter((w) => w.workouts_planned);
  const rate = logged.length ? Math.round((logged.reduce((n, w) => n + Math.min(w.workouts_done!, w.workouts_planned!), 0) / logged.reduce((n, w) => n + w.workouts_planned!, 0)) * 100) : null;
  // Head-to-head record against each opponent.
  const records = players.filter((p) => p.id !== subjectId).map((p) => {
    const games = fixtures.filter((f) => f.result && ((f.home_id === subjectId && f.away_id === p.id) || (f.away_id === subjectId && f.home_id === p.id)));
    const won = games.filter((f) => f.result!.outcome === (f.home_id === subjectId ? 'home' : 'away')).length, drawn = games.filter((f) => f.result!.outcome === 'draw').length;
    return { ...p, games: games.length, won, drawn, lost: games.length - won - drawn };
  }).filter((x) => x.games).sort((a, b) => b.won - a.won || a.lost - b.lost);
  return (
    <>
      {head}
      {row && mine.length > 0 ? <>
        <section aria-label="Summary" className="card mb-5 grid grid-cols-2 gap-x-4 gap-y-6 p-5 sm:grid-cols-4">
          <Figure label="Average score" value={pts(Number(avg.toFixed(1)))} note={`${signed(Number((avg - league).toFixed(1)))} on the league`} /><Figure label="Best gameweek" value={pts(best.total)} note={`Gameweek ${best.gw}`} />
          <Figure label="Workout completion" value={rate == null ? '–' : `${rate}%`} note={plural(logged.length, 'check-in')} /><Figure label="Head-to-head" value={`${row.won}–${row.drawn}–${row.lost}`} note="Won, drawn, lost" />
        </section>
        <Card title="Where your points came from" className="mb-5"><PointsChart data={mine} max={Math.max(scoring.total, ...mine.map((m) => m.total))} /></Card>
      </> : <Card className="mb-5"><Empty title="You did not play this season">The title race below shows how it went.</Empty></Card>}
      <div className="mb-8 grid items-start gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Title race"><p className="mb-3 text-mute">Total fitness points after each gameweek.</p><RaceChart data={race} players={players} me={subjectId} /></Card>
        <Card title="Against each rival" flush>{records.length ? <ul>{records.map((x) => <li key={x.id}><Link href={`/players/${x.id}`} className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 hover:bg-raised/50 sm:px-5"><span className="truncate">{x.name}</span><span className="num text-lg">{x.won}–{x.drawn}–{x.lost}</span></Link></li>)}</ul> : <div className="px-5"><Empty title="No fixtures played" /></div>}</Card>
      </div>
      {row && <><h2 className="mb-4 text-3xl">Training and body</h2><ProgressCharts progress={progress} own /></>}
    </>
  );
}
