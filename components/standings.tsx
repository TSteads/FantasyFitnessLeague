'use client';

import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';
import { ordinal, plural, pts, signed } from '@/lib/format';
import type { People, Standing } from '@/lib/types';
import { Avatar } from './kit';
import { CategoryTag, Movement, PointsForm, ResultForm } from './ui';

const MEDAL = ['', 'border-gold/60 bg-gold/15 text-gold', 'border-silver/50 bg-silver/12 text-silver', 'border-bronze/60 bg-bronze/15 text-bronze'];

// When the order changes, by sorting or because results came in, each row slides to its new place.
function useSlidingRows(order: string) {
  const body = useRef<HTMLTableSectionElement>(null);
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const row of body.current?.rows ?? []) {
      const id = row.dataset.player!, before = tops.current.get(id);
      if (!still && before !== undefined && before !== row.offsetTop) row.animate([{ transform: `translateY(${before - row.offsetTop}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
      tops.current.set(id, row.offsetTop);
    }
  }, [order]);
  return body;
}

type Key = keyof Pick<Standing, 'fitness_points' | 'last_points' | 'completed' | 'perfect' | 'played' | 'won' | 'drawn' | 'lost' | 'points_difference' | 'league_points'>;
type Column = { key: Key; label: string; short: string; wide?: boolean; strong?: boolean; show?: (v: number) => string };
const COLUMNS: Record<'overall' | 'h2h', Column[]> = {
  overall: [
    { key: 'last_points', label: 'Latest gameweek', short: 'GW' }, { key: 'completed', label: 'Gameweeks completed', short: 'Played', wide: true },
    { key: 'perfect', label: 'Perfect gameweeks', short: 'Perfect', wide: true }, { key: 'fitness_points', label: 'Total fitness points', short: 'Total', strong: true },
  ],
  h2h: [
    { key: 'played', label: 'Played', short: 'P', wide: true }, { key: 'won', label: 'Won', short: 'W' }, { key: 'drawn', label: 'Drawn', short: 'D' }, { key: 'lost', label: 'Lost', short: 'L' },
    { key: 'points_difference', label: 'Fitness points difference', short: 'Diff', wide: true, show: signed }, { key: 'league_points', label: 'League points', short: 'Pts', strong: true },
  ],
};

export function StandingsTable({ rows, people, kind, me, max, compact }: { rows: Standing[]; people: People; kind: 'overall' | 'h2h'; me: string; max: number; compact?: boolean }) {
  const [sort, setSort] = useState<{ key: Key; down: boolean } | null>(null);
  const place = (r: Standing) => (kind === 'overall' ? r.overall_position : r.h2h_position);
  const columns = COLUMNS[kind].filter((c) => !compact || c.strong || c.key === 'last_points');
  const sorted = [...rows].sort((a, b) => (sort && (Number(b[sort.key] ?? 0) - Number(a[sort.key] ?? 0)) * (sort.down ? 1 : -1)) || place(a) - place(b));
  const body = useSlidingRows(sorted.map((r) => r.user_id).join());
  const scored = rows.some((r) => r.completed > 0);
  const shared = new Set(rows.map(place).filter((p, i, all) => all.indexOf(p) !== i));
  return (
    <table className="w-full border-collapse text-left">
      <caption className="sr-only">{kind === 'overall' ? 'Overall fitness points' : 'Head-to-head league'}</caption>
      <thead>
        <tr className="text-sm text-mute">
          <th scope="col" className="w-14 py-2.5 pl-4 font-medium sm:pl-5"><span className="sr-only">Position</span></th>
          <th scope="col" className="py-2.5 font-medium">Player</th>
          {columns.map((c) => (
            <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.down ? 'descending' : 'ascending') : undefined} className={`py-1 text-right font-medium ${c.wide ? 'hidden sm:table-cell' : ''} ${c.strong ? 'pr-4 sm:pr-5 xl:pr-3' : ''}`}>
              {compact ? <abbr title={c.label} className="no-underline">{c.short}</abbr> : (
                <button type="button" title={`Sort by ${c.label.toLowerCase()}`} onClick={() => setSort(sort?.key !== c.key ? { key: c.key, down: true } : sort.down ? { key: c.key, down: false } : null)} className="inline-flex h-9 min-w-7 items-center justify-end gap-0.5 rounded px-1 transition-colors hover:text-ink sm:px-1.5">
                  {c.short}{sort?.key === c.key && <ChevronDown className={`size-3.5 ${sort.down ? '' : 'rotate-180'}`} aria-hidden />}
                </button>
              )}
            </th>
          ))}
          {!compact && <th scope="col" className="hidden py-2.5 pl-4 pr-5 font-medium xl:table-cell">Last five</th>}
        </tr>
      </thead>
      <tbody ref={body}>
        {sorted.map((r) => {
          const p = people[r.user_id];
          const mine = r.user_id === me;
          return (
            <tr key={r.user_id} data-player={r.user_id} className={`border-t border-line transition-colors ${mine ? 'bg-lime/6' : 'hover:bg-raised/40'}`}>
              <td className={`relative py-3 pl-4 pr-3 sm:pl-5 ${mine ? 'before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-lime' : ''}`}>
                <span className="flex flex-col items-start gap-0.5"><span className={`num ${scored && place(r) < 4 ? `grid h-7 min-w-7 place-items-center rounded-full border px-1 text-lg ${MEDAL[place(r)]}` : 'pl-1 text-[22px]'}`} title={shared.has(place(r)) ? 'Shared position' : undefined}><span>{place(r)}{shared.has(place(r)) && <span className="text-sm opacity-70">=</span>}</span></span>
                  <Movement now={place(r)} before={kind === 'overall' ? r.previous_overall : r.previous_h2h} /></span>
              </td>
              <td className="max-w-0 py-3 pr-2" style={{ width: '60%' }}>
                <Link href={`/players/${r.user_id}`} className="flex min-w-0 items-center gap-3 group">
                  <span className="contents max-[359px]:hidden"><Avatar person={p} /></span>
                  <span className="min-w-0"><span className="block truncate font-semibold group-hover:underline">{p?.display_name ?? 'Former player'}</span>
                    <span className="flex min-w-0 items-center gap-2 text-sm text-mute">{!compact && <CategoryTag category={r.category} />}{r.player_status === 'withdrawn' && <span>Withdrawn</span>}</span></span>
                </Link>
              </td>
              {columns.map((c) => <td key={c.key} className={`py-3 pl-2 text-right ${c.wide ? 'hidden sm:table-cell' : ''} ${c.strong ? 'num pr-4 text-[22px] sm:pr-5 xl:pr-3' : 'tabular-nums text-soft sm:pr-1.5'}`}>{r[c.key] == null ? '–' : (c.show ?? pts)(Number(r[c.key]))}</td>)}
              {!compact && <td className="hidden py-3 pl-4 pr-5 xl:table-cell">{kind === 'overall' ? <PointsForm form={r.points_form} max={max} /> : <ResultForm form={r.result_form} />}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// Explains, in words, why players level on points are in this order.
export function Tiebreaks({ rows, people, kind }: { rows: Standing[]; people: People; kind: 'overall' | 'h2h' }) {
  const notes: string[] = [];
  const name = (r: Standing) => people[r.user_id]?.display_name ?? 'Former player';
  const list = [...rows].sort((a, b) => (kind === 'overall' ? a.overall_position - b.overall_position : a.h2h_position - b.h2h_position));
  for (let i = 1; i < list.length; i++) {
    const [a, b] = [list[i - 1], list[i]];
    const level = kind === 'overall' ? a.fitness_points === b.fitness_points : a.league_points === b.league_points;
    if (!level || a.completed + b.completed === 0) continue;
    const at = kind === 'overall' ? a.overall_position : a.h2h_position;
    if (at === (kind === 'overall' ? b.overall_position : b.h2h_position)) notes.push(`${name(a)} and ${name(b)} share ${ordinal(at)}.`);
    else if (kind === 'overall') notes.push(`${name(a)} is ahead of ${name(b)} on ${a.completed !== b.completed ? `gameweeks completed (${a.completed} to ${b.completed})` : `perfect gameweeks (${a.perfect} to ${b.perfect})`}.`);
    else if (a.h2h_record !== b.h2h_record) notes.push(`${name(a)} is ahead of ${name(b)} on results between the players level on points (${plural(a.h2h_record, 'point')} to ${b.h2h_record}).`);
    else if (a.points_difference !== b.points_difference) notes.push(`${name(a)} is ahead of ${name(b)} on fitness points difference (${signed(a.points_difference)} to ${signed(b.points_difference)}).`);
    else notes.push(`${name(a)} is ahead of ${name(b)} on total fitness points (${pts(a.fitness_points)} to ${pts(b.fitness_points)}).`);
  }
  return (
    <div className="mt-4 max-w-prose text-sm text-mute">
      {notes.map((n) => <p key={n} className="text-soft">{n}</p>)}
      <p className={notes.length ? 'mt-2' : ''}>{kind === 'overall' ? 'Level on points? More gameweeks completed goes first, then more perfect gameweeks. Otherwise the position is shared.' : 'Win 3, draw 1. Level on points? Results between those players decide, then fitness points difference, then total fitness points.'}</p>
    </div>
  );
}
