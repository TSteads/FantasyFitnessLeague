import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PlayerPage } from '@/components/player-page';
import { getLeague, getViewer } from '@/lib/data';

export const metadata: Metadata = { title: 'Your profile' };

export default async function Profile() {
  const { current } = await getViewer();
  if (!current) redirect('/settings');
  const ctx = await getLeague();
  return <PlayerPage person={ctx.subject} own actions={<><Link href="/settings" className="btn btn-plain">{ctx.league.is_demo ? 'Your settings' : 'Edit profile'}</Link><Link href="/goals" className="btn btn-plain">{ctx.league.is_demo ? 'Goal' : 'Your goal'}</Link></>} />;
}
