import type { Metadata } from 'next';
import Link from 'next/link';
import { Bracket } from '@/components/bracket';
import { Badge } from '@/components/trophy';
import { Card, Empty } from '@/components/ui';
import { getLeague, rows } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import type { Cup, CupTie } from '@/lib/types';

export const metadata: Metadata = { title: 'Cup' };

export default async function CupPage() {
  const ctx = await getLeague();
  const db = await createClient();
  const [cup] = ctx.season ? (await rows<Cup>(db.from('cups').select('*').eq('season_id', ctx.season.id))).filter((c) => c.status !== 'cancelled') : [];
  if (!cup) return <Card><Empty title="No cup this season" action={ctx.isAdmin && ctx.season?.status === 'active' && <Link href="/admin/cup" className="btn btn-primary">Add a cup</Link>}>A knockout cup runs alongside the league, one round per gameweek.</Empty></Card>;
  const ties = await rows<CupTie>(db.from('cup_ties').select('*').eq('cup_id', cup.id));
  return (
    <>
      <h2 className="mb-5 text-3xl">{cup.name}</h2>
      {cup.winner_id && <div className="card mb-6 flex items-center gap-4 border-lime/50 p-5"><Badge code="cup_winner" tier="trophy" size="size-16" /><div><p className="text-mute">Winner</p><p className="mt-1 font-display text-3xl font-semibold">{ctx.people[cup.winner_id]?.display_name}</p></div></div>}
      <Bracket cup={cup} ties={ties} people={ctx.people} me={ctx.subjectId} />
    </>
  );
}
