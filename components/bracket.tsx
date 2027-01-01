import { pts } from '@/lib/format';
import type { Cup, CupTie, People } from '@/lib/types';
import { Avatar } from './kit';

const ROUND = ['Final', 'Semi-finals', 'Quarter-finals'];
const DECIDED: Record<string, string> = { goal: 'Won on goal points', workouts: 'Won on workout points', seed: 'Won as higher seed' };

export function Bracket({ cup, ties, people, me }: { cup: Cup; ties: CupTie[]; people: People; me: string }) {
  return (
    <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="flex min-w-max gap-6 pb-2">
        {Array.from({ length: cup.rounds }, (_, i) => i + 1).map((round) => (
          <section key={round} className="flex w-60 flex-col">
            <h3 className="text-lg">{ROUND[cup.rounds - round] ?? `Round ${round}`}</h3><p className="mb-4 mt-1 text-sm text-mute">Gameweek {cup.start_gameweek + round - 1}</p>
            <ul className="flex flex-1 flex-col justify-around gap-4">
              {ties.filter((t) => t.round === round).sort((a, b) => a.slot - b.slot).map((t) => (
                <li key={t.id} className="card overflow-hidden">
                  {([[t.home_id, t.home_points], [t.away_id, t.away_points]] as const).map(([id, points], side) => (
                    <div key={side} className={`flex h-12 items-center gap-2.5 px-3 ${side ? 'border-t border-line' : ''} ${t.winner_id && t.winner_id !== id ? 'text-mute' : ''} ${id === me ? 'bg-lime/6' : ''}`}>
                      {id ? <><Avatar person={people[id]} size="xs" /><span className={`min-w-0 flex-1 truncate ${t.winner_id === id ? 'font-semibold' : ''}`}>{people[id]?.display_name}</span><span className="num text-xl">{points == null ? '' : pts(points)}</span></> : <span className="text-mute">{t.decided_by === 'bye' ? 'Bye' : 'To be decided'}</span>}
                    </div>
                  ))}
                  {t.decided_by && DECIDED[t.decided_by] && <p className="border-t border-line bg-panel px-3 py-1.5 text-xs text-mute">{DECIDED[t.decided_by]}</p>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
