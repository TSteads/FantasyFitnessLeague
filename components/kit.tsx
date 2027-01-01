import type { Profile } from '@/lib/types';

// Players without a picture wear a shirt of their own, generated from their id.
const COLOURS = [
  ['#c8f432', '#1c201e'], ['#3f7fc4', '#f3f5f2'], ['#d9634a', '#f6e7c8'], ['#f3f5f2', '#22302a'], ['#2f8f6b', '#f0e2b0'],
  ['#e3b341', '#2a2440'], ['#7a5fc0', '#f3f5f2'], ['#26343f', '#8fd0e8'], ['#b8476a', '#f7d9e0'], ['#8a9a8f', '#151816'],
];
const SHIRT = 'M15 9 6.5 13 3 23l6 2.6V41h30V25.6L45 23l-3.5-10L33 9c-1.6 3-4.8 4.6-9 4.6S16.6 12 15 9Z';

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// The main colour of a player's shirt, used to tint their side of a fixture.
export const shirtColour = (id: string) => COLOURS[hash(id) % COLOURS.length][0];

export function Shirt({ seed, label }: { seed: string; label: string }) {
  const h = hash(seed);
  const [main, trim] = COLOURS[h % COLOURS.length];
  const pattern = (h >>> 8) % 5;
  const clip = `s${h.toString(36)}`;
  const initials = label.split(/[\s_]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <svg viewBox="0 0 48 48" className="size-full" aria-hidden="true">
      <defs><clipPath id={clip}><path d={SHIRT} /></clipPath></defs>
      <rect width="48" height="48" fill="#252a27" />
      <g clipPath={`url(#${clip})`}>
        <rect width="48" height="48" fill={main} />
        <g fill={trim} opacity="0.9">
          {pattern === 0 && [9, 21, 33].map((x) => <rect key={x} x={x} width="6" height="48" />)}
          {pattern === 1 && [17, 27, 37].map((y) => <rect key={y} y={y} width="48" height="5" />)}
          {pattern === 2 && <path d="M6 8 42 44h-9L2 14Z" />}
          {pattern === 3 && <rect x="24" width="24" height="48" />}
          {pattern === 4 && <path d="M0 8h11v18H0zM37 8h11v18H37z" />}
        </g>
      </g>
      <path d={SHIRT} fill="none" stroke="#111312" strokeOpacity="0.5" />
      <rect x="13.5" y="21.5" width="21" height="13" rx="3" fill="#111312" fillOpacity="0.86" />
      <text x="24" y="31.6" textAnchor="middle" fontSize="10" fontWeight="700" fill="#f3f5f2" fontFamily="var(--font-display)" letterSpacing="0.5">{initials}</text>
    </svg>
  );
}

const SIZES = { xs: 'size-7 rounded-md', sm: 'size-9 rounded-lg', md: 'size-12 rounded-xl', lg: 'size-16 sm:size-20 rounded-2xl', xl: 'size-18 min-[380px]:size-24 sm:size-28 rounded-3xl' };

export function Avatar({ person, size = 'sm' }: { person: Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'avatar_updated_at'> | undefined; size?: keyof typeof SIZES }) {
  return (
    <span className={`inline-block shrink-0 overflow-hidden bg-raised ring-1 ring-white/10 ring-inset ${SIZES[size]}`}>
      {person?.avatar_path ? (
        // Served by our own route, which checks that the viewer shares a league with this player.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/avatar/${person.id}?v=${Date.parse(person.avatar_updated_at ?? '') || 0}`} alt="" className="size-full object-cover" />
      ) : (
        <Shirt seed={person?.id ?? '?'} label={person?.display_name ?? '?'} />
      )}
    </span>
  );
}
