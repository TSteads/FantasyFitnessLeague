import type { Metadata } from 'next';
import Link from 'next/link';
import { Avatar } from '@/components/kit';
import { CategoryTag } from '@/components/ui';
import { getLeague } from '@/lib/data';

export const metadata: Metadata = { title: 'Players' };

export default async function LeagueMembers() {
  const { members, people, players } = await getLeague();
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {members.filter((m) => m.status === 'active').map((m) => {
        const p = people[m.user_id];
        const entry = players.find((x) => x.user_id === m.user_id);
        return (
          <li key={m.id}><Link href={`/players/${m.user_id}`} className="card flex h-full items-center gap-4 p-4 transition-colors hover:border-edge"><Avatar person={p} size="lg" />
            <span className="min-w-0"><span className="block truncate font-display text-2xl font-semibold">{p?.display_name}</span><span className="block truncate text-sm text-mute">@{p?.username}{m.role !== 'member' && `, ${m.role === 'owner' ? 'owner' : 'administrator'}`}</span>{entry && <span className="mt-1.5 block"><CategoryTag category={entry.category} /></span>}</span></Link></li>
        );
      })}
    </ul>
  );
}
