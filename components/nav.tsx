'use client';

import { BarChart3, CalendarDays, ClipboardCheck, Home, ShieldCheck, Trophy, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/home', label: 'Home', icon: Home, match: [] },
  { href: '/league', label: 'League', icon: Trophy, match: ['/seasons'] },
  { href: '/fixtures', label: 'Fixtures', icon: CalendarDays, match: [] },
  { href: '/check-in', label: 'Check-in', icon: ClipboardCheck, match: ['/goals'] },
  { href: '/stats', label: 'Statistics', short: 'Stats', icon: BarChart3, match: [] },
  { href: '/profile', label: 'Profile', icon: UserRound, match: ['/settings'] },
];
const isOn = (path: string, href: string, also: string[]) => [href, ...also].some((p) => path === p || path.startsWith(`${p}/`));

export function SideNav({ admin, pending, due }: { admin: boolean; pending: number; due: boolean }) {
  const path = usePathname();
  const items = admin ? [...ITEMS, { href: '/admin', label: 'Administration', icon: ShieldCheck, match: [] as string[] }] : ITEMS;
  return (
    <nav aria-label="Main" className="grid gap-1">
      {items.map(({ href, label, icon: Icon, match }) => {
        const on = isOn(path, href, match);
        return (
          <Link key={href} href={href} aria-current={on ? 'page' : undefined}
            className={`flex h-11 items-center gap-3 rounded-lg px-3 font-medium transition-colors ${on ? 'bg-raised text-ink' : 'text-mute hover:bg-raised/60 hover:text-ink'}`}>
            <Icon className={`size-5 ${on ? 'text-lime' : ''}`} aria-hidden />
            <span className="flex-1">{label}</span>
            {href === '/admin' && pending > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-lime px-1.5 text-xs font-bold text-bg">{pending}<span className="sr-only"> to review</span></span>}
            {href === '/check-in' && due && <span className="size-2 rounded-full bg-lime"><span className="sr-only">Check-in due</span></span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomNav({ due }: { due: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-6">
        {ITEMS.map(({ href, label, short, icon: Icon, match }: (typeof ITEMS)[number] & { short?: string }) => {
          const on = isOn(path, href, match);
          return (
            <li key={href}>
              <Link href={href} aria-current={on ? 'page' : undefined} className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${on ? 'text-ink' : 'text-mute'}`}>
                <Icon className={`size-[22px] ${on ? 'text-lime' : ''}`} aria-hidden />{short ?? label}
                {href === '/check-in' && due && <span className="absolute right-[calc(50%-16px)] top-2.5 size-2 rounded-full bg-lime ring-2 ring-panel"><span className="sr-only">Check-in due</span></span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
