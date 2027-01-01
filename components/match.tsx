import Link from 'next/link';
import type { FullFixture } from '@/lib/data';
import { pts } from '@/lib/format';
import type { People } from '@/lib/types';
import { Avatar, shirtColour } from './kit';

// Pitch markings under two floodlights, one in each player's colours.
export const Pitch = ({ home, away }: { home: string; away: string }) => (
  <>
    <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(60% 120% at 0% 50%, ${shirtColour(home)}2e, transparent 75%), radial-gradient(60% 120% at 100% 50%, ${shirtColour(away)}2e, transparent 75%)` }} />
    <svg viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 size-full text-line" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M200 0v200" /><circle cx="200" cy="100" r="58" /><path d="M0 45h46v110H0M400 45h-46v110h46" />
    </svg>
  </>
);

type Outcome = 'Win' | 'Draw' | 'Loss';
const TONE = { Win: 'text-up', Draw: 'text-mute', Loss: 'text-down' };

function Side({ id, people, big, outcome }: { id: string; people: People; big?: boolean; outcome: Outcome | null }) {
  return (
    <Link href={`/players/${id}`} className={`group relative flex min-w-0 flex-col items-center gap-2 text-center ${big ? 'sm:gap-3' : ''}`}>
      <Avatar person={people[id]} size={big ? 'xl' : 'md'} />
      <span className={`w-full font-semibold group-hover:underline ${big ? 'line-clamp-2 leading-tight sm:text-lg' : 'truncate'}`}>{people[id]?.display_name ?? 'Former player'}</span>
      {outcome && <span className={`-mt-1 text-sm font-medium ${TONE[outcome]}`}>{outcome}</span>}
    </Link>
  );
}

export function Match({ fixture: f, people, me, big, status }: { fixture: FullFixture; people: People; me?: string; big?: boolean; status?: string }) {
  const r = f.result;
  const mine = me === f.home_id || me === f.away_id;
  if (!f.away_id) {
    return (
      <article className={`card flex items-center gap-4 p-4 ${mine ? 'border-lime/50' : ''}`}><Avatar person={people[f.home_id]} size="md" />
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{people[f.home_id]?.display_name}</p><p className="text-sm text-mute">Bye week. Fitness points still count.</p></div>
        {r && <span className="num text-3xl">{pts(r.home_points)}</span>}</article>
    );
  }
  const outcome = (side: 'home' | 'away'): Outcome | null => (!r || r.outcome === 'bye' ? null : r.outcome === 'draw' ? 'Draw' : r.outcome === side ? 'Win' : 'Loss');
  return (
    <article className={`card relative grid grid-cols-1 content-center overflow-hidden ${mine ? 'border-lime/50' : ''}`}>
      {big && <Pitch home={f.home_id} away={f.away_id} />}
      <div className={`relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 ${big ? 'py-7 sm:gap-6 sm:px-8 sm:py-9' : 'py-5 sm:px-4'}`}>
        <Side id={f.home_id} people={people} big={big} outcome={outcome('home')} />
        <div className={`text-center ${big ? 'rounded-xl border border-line bg-panel px-3 py-2.5 shadow-card sm:px-5' : ''}`}>
          {r ? <p className={`num whitespace-nowrap ${big ? 'text-6xl sm:text-7xl' : 'text-4xl'}`}>{pts(r.home_points)}<span className="mx-1 text-mute">–</span>{pts(r.away_points)}</p> : <p className={`num text-mute ${big ? 'text-5xl' : 'text-3xl'}`}>v</p>}
          {status && <p className="mt-2 text-sm text-mute">{status}</p>}
        </div>
        <Side id={f.away_id} people={people} big={big} outcome={outcome('away')} />
      </div>
    </article>
  );
}
