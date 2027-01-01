import type { Metadata } from 'next';
import Link from 'next/link';
import { Countdown } from '@/components/countdown';
import { LinkPending } from '@/components/link-pending';
import { Match } from '@/components/match';
import { ScrollStrip } from '@/components/scroll-strip';
import { Card, Empty, PageHead, ResultMark } from '@/components/ui';
import { type FullFixture, getFixtures, getLeague } from '@/lib/data';
import { date, pts } from '@/lib/format';

export const metadata: Metadata = { title: 'Fixtures' };
const STATUS = { open: 'In play', closed: 'Awaiting confirmation', confirmed: 'Full time', scheduled: 'Upcoming', cancelled: 'Cancelled' };

export default async function Fixtures({ searchParams }: { searchParams: Promise<{ gw?: string }> }) {
  const ctx = await getLeague();
  const { season, gameweeks, people, subjectId, league, nowMs } = ctx;
  const fixtures = season ? await getFixtures(season.id) : [];
  if (!season || !fixtures.length) return <><PageHead title="Fixtures" /><Card><Empty title="No fixtures yet" action={ctx.isAdmin && <Link href="/admin/season" className="btn btn-primary">{season ? 'Generate fixtures' : 'Create a season'}</Link>}>{ctx.isAdmin ? 'They are drawn once at least two players have set a goal.' : 'They appear when your administrator draws them or starts the season.'}</Empty></Card></>;
  const { gw } = await searchParams;
  const current = ctx.openWeek ?? ctx.waitingWeeks[0] ?? (season.status === 'completed' ? ctx.lastWeek : ctx.nextWeek) ?? ctx.lastWeek ?? gameweeks[0];
  const week = gameweeks.find((g) => String(g.number) === gw) ?? current;
  const list = fixtures.filter((f) => f.gameweek_id === week.id);
  const isMine = (f: FullFixture) => f.home_id === subjectId || f.away_id === subjectId;
  const mine = list.find(isMine);
  const own = gameweeks.flatMap((g) => { const f = fixtures.find((x) => x.gameweek_id === g.id && isMine(x)); return f ? [{ g, f }] : []; });
  const mark = (f: FullFixture) => (!f.result ? null : f.result.outcome === 'bye' ? 'B' : f.result.outcome === 'draw' ? 'D' : (f.result.outcome === 'home') === (f.home_id === subjectId) ? 'W' : 'L');
  return (
    <>
      <PageHead title="Fixtures" sub={season.name} />
      <ScrollStrip label="Gameweek" current={week.number} className="-mx-4 mb-6 flex gap-1.5 px-4 pb-1 sm:mx-0 sm:px-0">
        {gameweeks.map((g) => <Link key={g.id} href={`/fixtures?gw=${g.number}`} scroll={false} aria-current={g.id === week.id ? 'page' : undefined} className={`flex h-14 min-w-14 shrink-0 flex-col items-center justify-center rounded-lg px-2 transition active:scale-95 ${g.id === week.id ? 'bg-lime text-bg' : 'border border-line text-soft hover:bg-raised'}`}><span className="num text-xl"><span className="sr-only">Gameweek </span>{g.number}</span><span className={`mt-1 text-[11px] leading-none ${g.id === week.id ? '' : 'text-mute'}`}>{g.id === current.id && g.status !== 'confirmed' ? 'Now' : date(g.starts_at, league.timezone)}</span><LinkPending /></Link>)}
      </ScrollStrip>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-3xl">Gameweek {week.number}</h2><p className="mt-1.5 text-mute">{STATUS[week.status]}</p></div>
        {week.status === 'open' && Date.parse(week.deadline_at) > nowMs && <p className="flex items-center gap-3 text-mute">Deadline in <Countdown to={week.deadline_at} now={nowMs} className="text-2xl text-ink" /></p>}</div>
      <div className="grid gap-4">
        {mine && <Match fixture={mine} people={people} me={subjectId} big status={STATUS[week.status]} />}
        <div className="grid gap-4 md:grid-cols-2">{list.filter((f) => f !== mine).sort((a, b) => Number(!a.away_id) - Number(!b.away_id)).map((f) => <Match key={f.id} fixture={f} people={people} status={f.result ? undefined : STATUS[week.status]} />)}</div>
      </div>
      {own.length > 0 && (
        <Card title={league.is_demo ? `${ctx.subject.display_name}'s season` : 'Your season'} className="mt-8" flush>
          <ol>{own.map(({ g, f }) => {
            const opponent = f.home_id === subjectId ? f.away_id : f.home_id;
            const m = mark(f);
            const [a, b] = f.result ? (f.home_id === subjectId ? [f.result.home_points, f.result.away_points] : [f.result.away_points, f.result.home_points]) : [null, null];
            return <li key={g.id}><Link href={`/fixtures?gw=${g.number}`} className="flex items-center gap-3 border-t border-line px-4 py-2.5 hover:bg-raised/50 sm:px-5"><span className="num w-8 text-lg text-mute">{g.number}</span><span className="min-w-0 flex-1 truncate">{opponent ? people[opponent]?.display_name : 'Bye week'}</span>
              {m ? <><span className="num text-xl">{pts(a)}{b != null && <> – {pts(b)}</>}</span><ResultMark result={m} /></> : <span className="text-sm text-mute">{date(g.starts_at, league.timezone)}</span>}</Link></li>;
          })}</ol>
        </Card>
      )}
    </>
  );
}
