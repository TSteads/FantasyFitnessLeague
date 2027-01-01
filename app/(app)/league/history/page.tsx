import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, Empty } from '@/components/ui';
import { getLeague, rows } from '@/lib/data';
import { longDate } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Award } from '@/lib/types';

export const metadata: Metadata = { title: 'Past seasons' };

export default async function HistoryPage() {
  const { seasons, people, league } = await getLeague();
  const past = seasons.filter((s) => s.status === 'completed');
  if (!past.length) return <Card><Empty title="No finished seasons yet">Champions, tables and trophies are kept here for good.</Empty></Card>;
  const db = await createClient();
  const awards = await rows<Award>(db.from('awards').select('*').in('season_id', past.map((s) => s.id)).eq('scope', 'season'));
  const names = (season: string, kind: string) => awards.filter((a) => a.season_id === season && a.kind === kind).map((a) => people[a.user_id]?.display_name ?? 'Former player').join(' and ') || 'Not awarded';
  const groups = [['', past.filter((s) => !s.archived_at)], ['Archive', past.filter((s) => s.archived_at)]] as const;
  return <div className="grid gap-8">{groups.filter(([, list]) => list.length).map(([title, list]) => (
    <section key={title}><h2 className={title ? 'mb-4 text-2xl' : 'sr-only'}>{title || 'Completed seasons'}</h2>
      <ul className="grid gap-3">{list.map((s) => (
        <li key={s.id}><Link href={`/seasons/${s.id}`} className="card card-link block p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-2xl">{s.name}</h3><span className="text-sm text-mute">{s.ended_at && `Ended ${longDate(s.ended_at, league.timezone)}`}</span></div>
          <dl className="mt-4 grid gap-4 sm:grid-cols-3">{[['season_champion', 'Season Champion'], ['h2h_champion', 'Head-to-Head Champion'], ['cup_winner', 'Cup Winner']].map(([kind, label]) => <div key={kind}><dt className="text-sm text-mute">{label}</dt><dd className="mt-0.5 font-semibold">{names(s.id, kind)}</dd></div>)}</dl></Link></li>))}</ul>
    </section>))}</div>;
}
