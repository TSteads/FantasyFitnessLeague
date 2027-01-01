import { notFound, redirect } from 'next/navigation';
import { PlayerPage } from '@/components/player-page';
import { getLeague } from '@/lib/data';

export default async function Player({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getLeague();
  if (id === ctx.userId) redirect('/profile');
  const person = ctx.people[id];
  if (!person) notFound();
  return <PlayerPage person={person} own={false} />;
}
