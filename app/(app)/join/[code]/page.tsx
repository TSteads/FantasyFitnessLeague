import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, Submit } from '@/components/forms';
import { Card } from '@/components/ui';
import { joinLeague, switchLeague } from '@/lib/actions/league';
import { plural } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'League invitation' };
type Preview = { error?: string; league_id: string; name: string; description: string; requires_approval: boolean; owner: string; members: number; my_status: string | null };

export default async function Join({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const db = await createClient();
  const { data } = await db.rpc('preview_invitation', { p_code: code });
  const league = data as Preview | null;
  if (!league || league.error) {
    return (
      <div className="max-w-md"><h1 className="text-4xl">Invitation not found</h1><p className="mt-3 text-soft">{league?.error ?? 'Please try again.'}</p>
        <Link href="/leagues" className="btn btn-plain mt-6">Enter another code</Link></div>
    );
  }
  return (
    <div className="max-w-md">
      <p className="mb-2 text-mute">{league.owner} invited you to join</p>
      <h1 className="mb-6 text-5xl">{league.name}</h1>
      <Card>
        {league.description && <p className="mb-4 text-soft">{league.description}</p>}
        <p className="mb-5 text-mute">{plural(league.members, 'member')}. {league.requires_approval ? 'An administrator approves new members.' : 'You can start right away.'}</p>
        {league.my_status === 'active' ? <form action={switchLeague}><input type="hidden" name="league" value={league.league_id} /><button className="btn btn-primary">You are already in. Open league</button></form>
          : league.my_status === 'pending' ? <p className="font-semibold">Your request is waiting for approval.</p>
          : <ActionForm action={joinLeague} hidden={{ code }} className="grid gap-4"><div className="flex flex-wrap gap-2"><Submit>{league.requires_approval ? 'Ask to join' : 'Join league'}</Submit><Link href="/home" className="btn btn-quiet">Not now</Link></div></ActionForm>}
      </Card>
    </div>
  );
}
