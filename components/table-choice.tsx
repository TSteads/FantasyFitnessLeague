'use client';

import Link from 'next/link';
import { LinkPending } from './link-pending';

// Switches between the two tables and remembers the choice on this device.
export function TableChoice({ kind }: { kind: 'overall' | 'h2h' }) {
  return (
    <div className="relative mb-4 inline-grid grid-cols-2 rounded-xl border border-line bg-panel p-1" role="group" aria-label="Choose a table">
      <span aria-hidden className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-raised shadow-card transition-transform duration-300 ease-out-soft ${kind === 'h2h' ? 'translate-x-full' : ''}`} />
      {([['overall', 'Fitness points'], ['h2h', 'Head-to-head']] as const).map(([id, label]) => (
        <Link key={id} href={`/league?table=${id}`} replace scroll={false} aria-current={kind === id ? 'page' : undefined} onClick={() => { document.cookie = `ffl_table=${id}; path=/; max-age=31536000; samesite=lax`; }}
          className={`relative rounded-lg px-4 py-2 text-center text-[15px] font-semibold transition-colors ${kind === id ? 'text-ink' : 'text-mute hover:text-ink'}`}>{label}<LinkPending /></Link>
      ))}
    </div>
  );
}
