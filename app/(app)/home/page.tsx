import type { Metadata } from 'next';
import Link from 'next/link';
import { ActivityList } from '@/components/activity';
import { Countdown } from '@/components/countdown';
import { ActionForm, Submit } from '@/components/forms';
import { Avatar } from '@/components/kit';
import { Match } from '@/components/match';
import { StandingsTable } from '@/components/standings';
import { Badge } from '@/components/trophy';
import { Bar, Breakdown, Card, CategoryTag, Empty, Figure, More, Movement, PageHead, ResultForm, ResultMark } from '@/components/ui';
import { loadDemo } from '@/lib/actions/league';
import { getAchievements, getBadges, getCheckins, getFixtures, getLeague, getProgress, getScoring, getStandings, getViewer, getWaiting, one, rows } from '@/lib/data';
import { dateTime, ordinal, plural, pts, signed } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Activity, Score } from '@/lib/types';

export const metadata: Metadata = { title: 'Home' };

export default async function Home() {
  const viewer = await getViewer();
  if (!viewer.current) return <Welcome name={viewer.me.display_name} pending={viewer.leagues.some((l) => l.pending)} />;
  const ctx = await getLeague();
  const { season, subject, subjectId, people, league, nowMs, lastWeek, openWeek } = ctx;
  const db = await createClient();
  const activity = await rows<Activity>(db.from('activity_events').select('*').eq('league_id', league.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(8));
  const feed = <Card title="League activity">{activity.length ? <ActivityList events={activity} people={people} now={nowMs} /> : <Empty title="Quiet so far" />}</Card>;
  const head = (
    <header className="mb-7 flex items-center gap-4">
      <Avatar person={subject} size="lg" />
      <div className="min-w-0"><h1 className="truncate text-4xl sm:text-5xl">{subject.display_name}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-mute">{season ? <>{season.name}{season.status === 'active' && `, gameweek ${(openWeek ?? ctx.waitingWeeks.at(-1) ?? ctx.nextWeek ?? lastWeek)?.number} of ${season.weeks}`}{season.status === 'completed' && ', final'}</> : league.name}{ctx.inSeason && <CategoryTag category={ctx.inSeason.category} />}</p></div>
    </header>
  );
  const waiting = ctx.isAdmin && !league.is_demo ? await getWaiting() : null;
  const todo = waiting && ([[waiting.checkins, 'check-in', 'to review', '/admin'], [waiting.members, 'request', 'to join', '/admin/members'], [waiting.goals, 'goal change', 'to decide', '/admin/members']] as const).filter(([n]) => n > 0);
  const tasks = todo && todo.length > 0 && (
    <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-card border border-lime/35 bg-lime/5 px-4 py-3 sm:px-5"><p className="font-semibold">Waiting for you</p>
      <div className="flex flex-wrap gap-2 sm:ml-auto">{todo.map(([n, what, then, href]) => <Link key={what} href={href} className="btn btn-plain btn-sm">{plural(n, what)} {then}</Link>)}</div></div>
  );
  if (!season || season.status === 'setup') {
    const entered = Boolean(ctx.inSeason);
    return <>{head}{tasks}<div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
      <Card>{!season ? <Empty title={ctx.isAdmin ? 'Create your first season' : 'Waiting for the first season'} action={ctx.isAdmin && <div className="flex flex-wrap gap-2"><Link href="/admin/season" className="btn btn-primary">Create a season</Link><Link href="/admin/members" className="btn btn-plain">Invite friends</Link></div>}>{ctx.isAdmin ? 'Pick a start date and a weekly deadline. Players then set their goals, and you start when everyone is ready.' : 'Your administrator is setting things up. You will get a notification when goals open.'}</Empty>
        : <><h2 className="text-3xl">{entered ? 'You are in' : `${season.name} is open`}</h2><p className="mt-2 text-soft">{entered ? 'Your goal is set. You can change it until the season starts.' : 'Set your goal to enter. It takes about two minutes.'}</p>
          <p className="mt-5 text-mute">Starts {dateTime(ctx.gameweeks[0].starts_at, league.timezone)}. {plural(ctx.players.length, 'player')} entered so far.</p>
          <div className="mt-5 flex flex-wrap gap-2"><Link href={entered ? '/goals' : '/goals/edit'} className={`btn ${entered ? 'btn-plain' : 'btn-primary'}`}>{entered ? 'Your goal' : 'Set your goal'}</Link>{ctx.isAdmin && <Link href="/admin/season" className="btn btn-plain">Season setup</Link>}</div></>}</Card>
      {feed}</div></>;
  }

  const [table, fixtures, last, mine, badges, all, progress] = await Promise.all([
    getStandings(season.id), getFixtures(season.id), lastWeek && one<Score>(db.from('scores').select('*').eq('gameweek_id', lastWeek.id).eq('user_id', subjectId).maybeSingle()), getCheckins(subjectId, season.id), getBadges(subjectId), getAchievements(), getProgress(subjectId, season.id),
  ]);
  const scoring = await getScoring((lastWeek ?? ctx.gameweeks[0]).scoring_config_id);
  const row = table.find((r) => r.user_id === subjectId);
  const isMine = (f: (typeof fixtures)[number]) => f.home_id === subjectId || f.away_id === subjectId;
  const focus = openWeek ?? ctx.waitingWeeks[0] ?? ctx.nextWeek;
  const next = focus && fixtures.find((f) => f.gameweek_id === focus.id && isMine(f));
  const rival = next && (next.home_id === subjectId ? next.away_id : next.home_id);
  const rivalRow = table.find((r) => r.user_id === rival);
  const checkin = focus && mine.find((c) => c.gameweek_id === focus.id);
  const lastFixture = lastWeek && fixtures.find((f) => f.gameweek_id === lastWeek.id && isMine(f));
  const lastRival = lastFixture && (lastFixture.home_id === subjectId ? lastFixture.away_id : lastFixture.home_id);
  const r = lastFixture?.result;
  const outcome = !r ? null : r.outcome === 'bye' ? 'B' : r.outcome === 'draw' ? 'D' : (r.outcome === 'home') === (lastFixture!.home_id === subjectId) ? 'W' : 'L';
  const sorted = [...mine].sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
  const done = sorted.reduce((n, c) => n + Math.min(c.workouts_done, c.workouts_planned), 0);
  const planned = sorted.reduce((n, c) => n + c.workouts_planned, 0);
  const latest = sorted.at(-1);
  const weights = progress.weeks.filter((w) => w.weight != null);
  const lifts = Object.values(Object.groupBy(progress.strength ?? [], (s) => s.exercise.toLowerCase())).map((l) => ({ name: l![0].exercise, now: Math.max(...l!.map((x) => x.weight_kg)), gain: Math.max(...l!.map((x) => x.weight_kg)) - l![0].weight_kg }));
  const around = row ? Math.min(Math.max(table.indexOf(row) - 2, 0), Math.max(table.length - 5, 0)) : 0;
  const recent = [...new Map(badges.map((b) => [b.code, b])).values()].slice(0, 4);

  return (
    <>
      {head}
      {tasks}
      {focus && next && (
        <section className="mb-5 grid gap-5 lg:grid-cols-[1fr_290px]">
          <Match fixture={next} people={people} me={subjectId} big status={`Gameweek ${focus.number}`} />
          <div className="card flex flex-col p-5">
            {openWeek && Date.parse(openWeek.closes_at) > nowMs ? <><p className="text-mute">{Date.parse(openWeek.deadline_at) > nowMs ? 'Check-in closes in' : 'Late window closes in'}</p><Countdown to={Date.parse(openWeek.deadline_at) > nowMs ? openWeek.deadline_at : openWeek.closes_at} now={nowMs} className="mt-2.5 text-[40px]" /></>
              : focus.status === 'scheduled' ? <><p className="text-mute">Opens in</p><Countdown to={focus.starts_at} now={nowMs} className="mt-2.5 text-[40px]" /></> : <><p className="text-mute">Gameweek {focus.number}</p><p className="mt-2 font-display text-2xl font-semibold leading-tight">Results are being confirmed</p></>}
            <p className="mt-3">{checkin ? <><strong>{pts(checkin.provisional.total)} points</strong>, {checkin.status === 'approved' ? 'approved' : 'provisional'}</> : focus.status === 'open' ? 'Not submitted yet' : ''}</p>
            {ctx.inSeason && focus.status !== 'scheduled' && <Link href="/check-in" className={`btn mt-4 w-full ${checkin || focus.status !== 'open' ? 'btn-plain' : 'btn-primary'}`}>{checkin || focus.status !== 'open' ? 'View check-in' : 'Check in now'}</Link>}
            {rivalRow && <div className="mt-5 lg:mt-auto lg:pt-5"><div className="border-t border-line pt-4"><p className="text-sm text-mute">{people[rival!]?.display_name} is {ordinal(rivalRow.h2h_position)} head-to-head</p><div className="mt-2"><ResultForm form={rivalRow.result_form} /></div></div></div>}
          </div>
        </section>
      )}
      {row && (
        <section aria-label="Your standing" className="card mb-5 grid grid-cols-2 gap-x-4 gap-y-6 p-5 sm:grid-cols-4">
          <Figure label="Overall position" value={ordinal(row.overall_position)} note={<Movement now={row.overall_position} before={row.previous_overall} />} /><Figure label="Fitness points" value={pts(row.fitness_points)} note={plural(row.perfect, 'perfect gameweek')} />
          <Figure label="League points" value={row.league_points} note={`${ordinal(row.h2h_position)} head-to-head`} /><Figure label="Recent results" value={`${row.won}–${row.drawn}–${row.lost}`} note={<ResultForm form={row.result_form} />} />
        </section>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-2 3xl:grid-cols-3">
        {last && lastWeek && (
          <Card title={`Gameweek ${lastWeek.number} result`} action={<More href="/fixtures">All results</More>}>
            <div className="mb-5 mt-1 flex items-center justify-between gap-3"><p className="num text-6xl">{pts(last.total)}<span className="text-2xl text-mute"> / {pts(scoring!.total)}</span></p>
              {outcome && <p className="flex items-center gap-2.5 text-right text-soft">{lastRival ? `${outcome === 'W' ? 'Beat' : outcome === 'L' ? 'Lost to' : 'Drew with'} ${people[lastRival]?.display_name}` : 'Bye week'}<ResultMark result={outcome} /></p>}</div>
            {last.submitted ? <Breakdown points={{ goal: last.goal_points, workouts: last.workout_points, nutrition: last.nutrition_points, checkin: last.checkin_points }} max={{ goal: scoring!.goal_max, workouts: scoring!.workouts_max, nutrition: scoring!.nutrition_max, checkin: scoring!.checkin_max }} /> : <p className="text-mute">No check-in, so no points.</p>}
          </Card>
        )}
        <Card title="Your progress" className={last ? '' : '3xl:col-span-2'} action={<More href="/stats">Statistics</More>}>
          {latest ? <div className="grid gap-5 pt-1">
            {progress.goal && <div><p className="text-soft">{progress.goal.objective}</p>{latest.goal_progress_pct != null && progress.goal.goal_type !== 'weight_range' && <><p className="mb-2 mt-3 flex justify-between"><span>{progress.goal.goal_type === 'habit' ? 'Latest week' : 'Season goal'}</span><span className="num text-lg">{pts(latest.goal_progress_pct)}%</span></p><Bar value={latest.goal_progress_pct} max={100} /></>}</div>}
            <div><p className="mb-2 flex justify-between"><span>Workouts completed</span><span className="num text-lg">{done} / {planned}</span></p><Bar value={done} max={planned} tone="bg-[#3987e5]" /></div>
            {(weights.length > 1 || lifts.length > 0) && <dl className="grid gap-2 border-t border-line pt-4">{weights.length > 1 && <div className="flex justify-between gap-3"><dt className="text-mute">Weight</dt><dd>{pts(weights.at(-1)!.weight)} kg <span className="text-mute">({signed(Number((Number(weights.at(-1)!.weight) - Number(weights[0].weight)).toFixed(1)))})</span></dd></div>}
              {lifts.slice(0, 3).map((l) => <div key={l.name} className="flex justify-between gap-3"><dt className="text-mute">{l.name}</dt><dd>{pts(l.now)} kg{l.gain > 0 && <span className="text-up"> +{pts(l.gain)}</span>}</dd></div>)}</dl>}
          </div> : <Empty title="Nothing logged yet">Your goal progress and workouts show up after your first check-in.</Empty>}
        </Card>
        <Card title="Table" className="3xl:col-span-2" action={<More href="/league">Full table</More>} flush><StandingsTable rows={table.slice(around, around + 5)} people={people} kind="overall" me={subjectId} max={scoring?.total ?? 20} compact /></Card>
        <div className="grid gap-5 3xl:col-start-3 3xl:row-span-2 3xl:row-start-1">
          <Card title="Achievements" action={<More href="/profile">All badges</More>}>{recent.length ? <ul className="grid grid-cols-4 gap-2 pt-1">{recent.map((b) => { const a = all.find((x) => x.code === b.code)!; return <li key={b.code} className="flex flex-col items-center gap-2 text-center text-sm leading-tight text-soft"><Badge code={a.code} tier={a.tier} size="size-14" />{a.name}</li>; })}</ul> : <Empty title="No badges yet">Your first confirmed check-in earns one.</Empty>}</Card>
          {feed}
        </div>
      </div>
    </>
  );
}

function Welcome({ name, pending }: { name: string; pending: boolean }) {
  return (
    <div className="max-w-3xl">
      <PageHead title={`Welcome, ${name}`} sub={pending ? 'Your request to join is waiting for approval. In the meantime:' : 'Get a league going, or join one.'} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card><h2 className="text-2xl">Start a league</h2><p className="mb-5 mt-2 text-soft">Name it, share the link and set the first season up together.</p><Link href="/leagues/new" className="btn btn-primary">Create a league</Link></Card>
        <Card><h2 className="text-2xl">Join your friends</h2><p className="mb-5 mt-2 text-soft">Open the link they sent you, or type in the join code.</p><Link href="/leagues" className="btn btn-plain">Enter a code</Link></Card>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-4"><p className="text-mute">Just want a look? Load a private demo league with fictional players.</p><ActionForm action={loadDemo}><Submit className="btn-quiet">Load demo league</Submit></ActionForm></div>
    </div>
  );
}
