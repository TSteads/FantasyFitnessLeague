import type { Achievement } from '@/lib/types';

const METAL = { bronze: ['#c58a5a', '#7d5233'], silver: ['#b9c2cb', '#6d7780'], gold: ['#e3b341', '#8f6a17'], trophy: ['#c8f432', '#6f8c12'] } as const;

// One drawing per honour, on a shield whose metal shows how hard it was to earn.
const ART: Record<string, React.ReactNode> = {
  first_checkin: <path d="m17 25 5 5 10-11" />,
  perfect_gameweek: <><circle cx="24" cy="24" r="8.5" /><circle cx="24" cy="24" r="3" fill="currentColor" /></>,
  five_checkins: <path d="M15 31V21m4.5 10V21M24 31V21m4.5 10V21M13 29l21-7" />,
  three_wins: <path d="m16 30 8-6 8 6m-16-6 8-6 8 6m-16-6 8-6 8 6" />,
  five_wins: <path d="M26 13 17 26h6l-2 10 10-14h-6Z" fill="currentColor" />,
  iron_month: <path d="M14 20v8m3.500-11v14M17.500 24h13M30.500 17v14M34 20v8" />,
  goal_machine: <><path d="M14 32V17h20v15" /><path d="M14 22h20M14 27h20M21 17v15m6-15v15" strokeWidth="1.200" /></>,
  century: <text x="24" y="29.500" textAnchor="middle" fontSize="15" fontWeight="700" fill="currentColor" stroke="none" fontFamily="var(--font-display)">100</text>,
  most_improved: <path d="M14 31 21 24l4 4 9-11m-7 0h7v7" />,
  consistency_champion: <><circle cx="24" cy="24" r="9" /><path d="M24 18.500V24l4 2.500" /></>,
  comeback: <path d="M32 29a9 9 0 1 1 .5-9M33 14v6.500h-6.500" />,
};
const Cup = <path d="M17 14h14v7a7 7 0 0 1-14 0Zm0 2h-4c0 5 2 7 5 7m13-7h4c0 5-2 7-5 7M24 28v4m-5 3h10" />;

export function Badge({ code, tier, earned = true, size = 'size-14' }: { code: string; tier: Achievement['tier']; earned?: boolean; size?: string }) {
  const [light, dark] = earned ? METAL[tier] : ['#454d48', '#2e3430'];
  return (
    <svg viewBox="0 0 48 48" className={`${size} shrink-0`} aria-hidden="true">
      <path d="M24 2.500 42 8v17c0 10-7.500 16.500-18 20.500C13.500 41.500 6 35 6 25V8Z" fill={dark} />
      <path d="M24 5.500 39.300 10.200V25c0 8.300-6.100 13.800-15.300 17.500C14.800 38.800 8.700 33.300 8.700 25V10.200Z" fill="#171a19" stroke={light} strokeWidth="1.500" />
      <g fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" style={{ color: light }}>{ART[code] ?? Cup}</g>
    </svg>
  );
}

export function Logo({ className = 'size-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path d="M24 2 43 8v17c0 10.500-8 17-19 21C13 42 5 35.500 5 25V8Z" fill="#c8f432" />
      <path d="M13 31V20m5.500 14V16M29.500 34V16M35 31V20M18.500 25h11" stroke="#111312" strokeWidth="4" strokeLinecap="round" fill="none" />
    </svg>
  );
}
