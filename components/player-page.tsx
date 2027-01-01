import Link from 'next/link';
import { getAchievements, getBadges, getFixtures, getLeague, getProgress, getScores, getStandings, rows } from '@/lib/data';
import { awardName, longDate, ordinal, pts } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Award, FinalStanding, Profile } from '@/lib/types';
import { BadgeGrid } from './badges';
import { Avatar } from './kit';
import { PhotoGrid } from './photo-grid';
import { ProgressCharts } from './progress-charts';
import { Badge } from './trophy';
import { Card, CategoryTag, Empty, Figure, Movement, PointsForm, ResultForm } from './ui';

// A player's page, laid out like a football player profile. `own` adds the parts only the player needs.
export async function PlayerPage({ person, own, actions }: { person: Profile; own: boolean; actions?: React.ReactNode }) {
  const ctx = await getLeague();
  const { season, seasons, league } = ctx;
  const running = season && season.status !== 'setup' ? season : null;
  const db = await createClient();
  const seasonIds = seasons.map((s) => s.id);
  const [table, scores, fixtures, badges, all, progress, past, awards] = await Promise.all([
    running ? getStandings(running.id) : [], running ? getScores(running.id) : [], running ? getFixtures(running.id) : [], getBadges(person.id), getAchievements(), getProgress(person.id, running?.id ?? null),
    seasonIds.length ? rows<FinalStanding>(db.from('season_standings').select('*').eq('user_id', person.id).in('season_id', seasonIds)) : [],
    seasonIds.length ? rows<Award>(db.from('awards').select('*').eq('user_id', person.id).in('season_id', seasonIds)) : [],
  ]);
  const here = badges.filter((b) => b.league_id === league.id);
  const row = table.find((r) => r.user_id === person.id);
  const entry = ctx.players.find((p) => p.user_id === person.id);
  const weekly = ctx.gameweeks.filter((g) => g.status === 'confirmed').map((g) => ({ g, s: scores.find((s) => s.gameweek_id === g.id && s.user_id === person.id), f: fixtures.find((f) => f.gameweek_id === g.id && [f.home_id, f.away_id].includes(person.id)) })).filter((x) => x.s).reverse();
  const trophies = ['season_champion', 'h2h_champion', 'cup_winner'].flatMap((code) => all.filter((a) => a.code === code));
  const weeklyAwards = Object.entries(Object.groupBy(awards.filter((a) => a.scope !== 'season'), (a) => a.kind));
  const member = ctx.members.find((m) => m.user_id === person.id);
  return (
    <>
      <section className="card mb-5 overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4 p-5 sm:p-7">
          <Avatar person={person} size="xl" />
          <div className="min-w-0 flex-1 basis-56"><h1 className="text-5xl leading-[0.95] sm:text-6xl">{person.display_name}</h1>
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-mute"><span>@{person.username}</span>{entry && <CategoryTag category={entry.category} />}{member?.joined_at && <span>Joined {longDate(member.joined_at, league.timezone)}</span>}</p>
            {person.bio && <p className="mt-3 max-w-prose text-soft">{person.bio}</p>}{progress.goal && <p className="mt-3 max-w-prose"><span className="text-mute">Objective: </span>{progress.goal.objective}</p>}</div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
        {row && <div className="grid grid-cols-2 gap-x-4 gap-y-6 border-t border-line bg-panel p-5 sm:grid-cols-3 sm:px-7 lg:grid-cols-5">
          <Figure label="Position" value={ordinal(row.overall_position)} note={<Movement now={row.overall_position} before={row.previous_overall} />} /><Figure label="Fitness points" value={pts(row.fitness_points)} note={<PointsForm form={row.points_form} max={20} />} /><Figure label="Last gameweek" value={pts(row.last_points)} note={`${row.perfect} perfect`} />
          <Figure label="League points" value={row.league_points} note={`${ordinal(row.h2h_position)} head-to-head`} /><Figure label="Won, drawn, lost" value={`${row.won}–${row.drawn}–${row.lost}`} note={<ResultForm form={row.result_form} />} /></div>}
      </section>
      <section className="mb-5 grid gap-5 sm:grid-cols-3">{trophies.map((t) => {
        const won = here.filter((b) => b.code === t.code);
        return <div key={t.code} className={`card flex items-center gap-4 p-4 ${won.length ? '' : 'bg-panel!'}`}><Badge code={t.code} tier="trophy" earned={won.length > 0} size="size-14" /><div className="min-w-0"><p className="num text-3xl">{won.length}</p><p className="mt-1 text-sm leading-tight text-mute">{t.name}{won.length > 0 && <span className="block text-soft">{won.map((w) => seasons.find((s) => s.id === w.season_id)?.name).join(', ')}</span>}</p></div></div>;
      })}</section>
      <div className="mb-8 grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Achievements">{here.length || own ? <div className="pt-3"><BadgeGrid all={all.filter((a) => a.tier !== 'trophy')} earned={here} showLocked={own} /></div> : <Empty title="No badges yet" />}</Card>
        <div className="grid gap-5">
          <Card title="Gameweek by gameweek" flush>{weekly.length ? <ol tabIndex={0} aria-label="Scores, newest first" className="max-h-80 overflow-y-auto">{weekly.map(({ g, s, f }) => {
            const rival = f && (f.home_id === person.id ? f.away_id : f.home_id);
            return <li key={g.id} className="flex items-center gap-3 border-t border-line px-4 py-2.5 sm:px-5"><span className="num w-7 text-lg text-mute">{g.number}</span><span className="min-w-0 flex-1 truncate">{rival ? `v ${ctx.people[rival]?.display_name}` : 'Bye week'}</span>{s!.is_perfect && <span className="text-sm text-lime">Perfect</span>}<span className="num text-xl">{pts(s!.total)}</span></li>;
          })}</ol> : <div className="px-5"><Empty title="No results this season yet" /></div>}</Card>
          {weeklyAwards.length > 0 && <Card title="Weekly and monthly awards"><ul className="grid gap-2">{weeklyAwards.map(([kind, list]) => <li key={kind} className="flex justify-between"><span>{awardName[kind]}</span><span className="num text-lg">×{list!.length}</span></li>)}</ul></Card>}
        </div>
      </div>
      {running && entry && <section className="mb-8"><h2 className="mb-4 text-3xl">Training and body</h2><ProgressCharts progress={progress} own={own} /></section>}
      {progress.photos && progress.photos.length > 0 && <section className="mb-8"><h2 className="mb-4 text-3xl">Progress photos</h2><PhotoGrid photos={progress.photos} own={own && !league.is_demo} timezone={league.timezone} /></section>}
      <Card title="Previous seasons" flush>{past.length ? (
        <div className="relative overflow-x-auto"><table className="w-full text-left"><thead><tr className="text-sm text-mute">{['Season', 'Overall', 'Points', 'H2H', 'W–D–L'].map((h, i) => <th key={h} className={`px-4 py-2 font-medium sm:px-5 ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{seasons.filter((s) => past.some((p) => p.season_id === s.id)).map((s) => { const p = past.find((x) => x.season_id === s.id)!; return <tr key={s.id} className="border-t border-line"><td className="px-4 py-3 sm:px-5"><Link href={`/seasons/${s.id}`} className="font-medium hover:underline">{s.name}</Link></td><td className="num px-4 text-right text-lg sm:px-5">{ordinal(p.overall_position)}</td><td className="num px-4 text-right text-lg sm:px-5">{pts(p.fitness_points)}</td><td className="num px-4 text-right text-lg sm:px-5">{ordinal(p.h2h_position)}</td><td className="num whitespace-nowrap px-4 text-right text-lg sm:px-5">{p.won}–{p.drawn}–{p.lost}</td></tr>; })}</tbody></table></div>
      ) : <div className="px-5"><Empty title="No finished seasons yet" /></div>}</Card>
    </>
  );
}
