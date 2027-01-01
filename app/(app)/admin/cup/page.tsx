import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, ConfirmButton, Field, Submit } from '@/components/forms';
import { Card, Empty } from '@/components/ui';
import { cancelCup, createCup } from '@/lib/actions/season';
import { requireAdmin, rows } from '@/lib/data';
import { plural } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Cup } from '@/lib/types';

export const metadata: Metadata = { title: 'Knockout cup' };

export default async function AdminCup() {
  const { season, players, gameweeks } = await requireAdmin();
  if (season?.status !== 'active') return <Card><Empty title="No season is running">You can add a knockout cup once a season has started.</Empty></Card>;
  const db = await createClient();
  const cups = await rows<Cup>(db.from('cups').select('*').eq('season_id', season.id));
  const cup = cups.find((c) => c.status !== 'cancelled');
  if (cup) return (
    <Card title={cup.name} className="max-w-xl"><p className="text-soft">{plural(cup.rounds, 'round')}, starting in gameweek {cup.start_gameweek}. {cup.status === 'completed' ? 'The cup has been won.' : 'Results settle themselves from confirmed gameweeks.'}</p>
      <div className="mt-5 flex flex-wrap gap-2"><Link href="/league/cup" className="btn btn-plain">View bracket</Link>{cup.status === 'active' && <ConfirmButton action={cancelCup} hidden={{ id: cup.id }} className="btn-quiet" danger label="Cancel cup" title={`Cancel ${cup.name}?`} body="The bracket is abandoned. League results are not affected, and you can draw a new cup." confirm="Cancel cup" />}</div></Card>
  );
  const count = players.filter((p) => p.status === 'active').length;
  const starts = gameweeks.filter((g) => g.status === 'scheduled');
  const sizes = [2, 4, 8, 16].filter((n) => n < count);
  return (
    <Card title="Add a knockout cup" className="max-w-xl">
      <p className="mb-5 text-mute">Players are seeded by the overall table. Each round uses the points from one gameweek, and top seeds get any byes. Level ties go to goal points, then workouts, then the higher seed.</p>
      {starts.length ? (
        <ActionForm action={createCup} hidden={{ season: season.id }} className="grid gap-5">
          <Field label="Cup name"><input className="field" name="name" required maxLength={50} defaultValue={`${season.name} Cup`} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Who qualifies"><select className="field" name="qualifiers" defaultValue=""><option value="">Everyone ({count})</option>{sizes.map((n) => <option key={n} value={n}>Top {n}</option>)}</select></Field>
            <Field label="First round" hint={`Everyone needs ${plural(Math.ceil(Math.log2(Math.max(count, 2))), 'round')}.`}><select className="field" name="start">{starts.map((g) => <option key={g.id} value={g.number}>Gameweek {g.number}</option>)}</select></Field>
          </div>
          <div><Submit>Draw the cup</Submit></div>
        </ActionForm>
      ) : <Empty title="Too late this season">There are no gameweeks left to play a cup in.</Empty>}
    </Card>
  );
}
