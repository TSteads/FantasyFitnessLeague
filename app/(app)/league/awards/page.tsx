import type { Metadata } from 'next';
import Link from 'next/link';
import { Avatar } from '@/components/kit';
import { ScrollStrip } from '@/components/scroll-strip';
import { Card, Empty } from '@/components/ui';
import { getLeague, rows } from '@/lib/data';
import { awardDetail, awardName } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Award } from '@/lib/types';

export const metadata: Metadata = { title: 'Awards' };
const ORDER = ['highest_scorer', 'perfect_week', 'biggest_improvement', 'best_comeback', 'most_consistent'];

export default async function Awards({ searchParams }: { searchParams: Promise<{ gw?: string }> }) {
  const ctx = await getLeague();
  const { season, people, gameweeks } = ctx;
  const confirmed = gameweeks.filter((g) => g.status === 'confirmed');
  if (!season || !confirmed.length) return <Card><Empty title="No awards yet">The first ones are handed out when gameweek 1 is confirmed.</Empty></Card>;
  const db = await createClient();
  const awards = await rows<Award>(db.from('awards').select('*').eq('season_id', season.id));
  const { gw } = await searchParams;
  const week = confirmed.find((g) => String(g.number) === gw) ?? confirmed.at(-1)!;
  const weekly = ORDER.map((kind) => [kind, awards.filter((a) => a.gameweek_id === week.id && a.kind === kind)] as const).filter(([, list]) => list.length);
  const monthly = awards.filter((a) => a.scope === 'month').sort((a, b) => b.month! - a.month!);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
      <Card title={`Gameweek ${week.number}`} flush>
        <ScrollStrip label="Gameweek" current={week.number} className="flex gap-1.5 px-4 pb-4 sm:px-5">{confirmed.map((g) => <Link key={g.id} href={`/league/awards?gw=${g.number}`} scroll={false} aria-current={g.id === week.id ? 'page' : undefined} className={`num grid h-9 min-w-9 shrink-0 place-items-center rounded-lg px-2 text-lg ${g.id === week.id ? 'bg-lime text-bg' : 'border border-line text-soft hover:bg-raised'}`}>{g.number}</Link>)}</ScrollStrip>
        <ul>{weekly.map(([kind, list]) => (
          <li key={kind} className="border-t border-line px-4 py-4 sm:px-5"><p className="text-sm text-mute">{awardName[kind]}</p>
            <ul className="mt-2 grid gap-2.5">{list.map((a) => <li key={a.id}><Link href={`/players/${a.user_id}`} className="group flex items-center gap-3"><Avatar person={people[a.user_id]} /><span><span className="block font-semibold group-hover:underline">{people[a.user_id]?.display_name}</span><span className="text-sm text-mute">{awardDetail(kind, a.value)}</span></span></Link></li>)}</ul></li>))}
          {!weekly.length && <li className="px-5 py-3 text-mute">Nobody checked in that week.</li>}</ul>
      </Card>
      <Card title="Player of the Month" flush>
        {monthly.length ? <ul>{monthly.map((a) => (
          <li key={a.id} className="border-t border-line px-4 py-3.5 first:border-0 sm:px-5"><Link href={`/players/${a.user_id}`} className="group flex items-center gap-3"><Avatar person={people[a.user_id]} size="md" /><span><span className="block font-semibold group-hover:underline">{people[a.user_id]?.display_name}</span><span className="text-sm text-mute">Gameweeks {a.month! * 4 - 3} to {Math.min(a.month! * 4, season.weeks)}. {awardDetail(a.kind, a.value)}</span></span></Link></li>))}</ul>
          : <div className="px-5"><Empty title="Decided after gameweek 4" /></div>}
        <p className="border-t border-line px-4 pb-2 pt-3.5 text-sm text-mute sm:px-5">Every four gameweeks. The rating out of 100 counts points (60), personal goals (15), consistency (15) and attendance (10).</p>
      </Card>
    </div>
  );
}
