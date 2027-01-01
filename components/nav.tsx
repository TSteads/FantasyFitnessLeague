'use client';

import { BarChart3, CalendarDays, ClipboardCheck, Home, type LucideIcon, ShieldCheck, Trophy, UserRound } from 'lucide-react';
import Link from 'next/link';
import { LinkPending } from './link-pending';
import { usePathname } from 'next/navigation';

type Item = { href: string; label: string; short?: string; icon: LucideIcon; match: string[] };
const ITEMS: Item[] = [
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
  const items = admin ? [...ITEMS, { href: '/admin', label: 'Administration', short: 'Admin', icon: ShieldCheck, match: [] }] : ITEMS;
  return (
    <nav aria-label="Main" className="grid gap-1">
      {items.map(({ href, label, short, icon: Icon, match }: Item) => {
        const on = isOn(path, href, match);
        return (
          <Link key={href} href={href} aria-current={on ? 'page' : undefined}
            className={`relative flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium transition-colors before:absolute before:inset-y-2 before:-left-3 before:w-[3px] before:rounded-r before:bg-lime before:transition-transform lg:h-11 lg:flex-row lg:gap-3 lg:px-3 lg:text-[15px] ${on ? 'bg-raised text-ink shadow-card' : 'text-mute before:scale-y-0 hover:bg-raised/60 hover:text-ink'}`}>
            <Icon className={`size-5 ${on ? 'text-lime' : ''}`} aria-hidden />
            <span className="lg:hidden">{short ?? label}</span><span className="hidden flex-1 lg:block">{label}</span>
            {href === '/admin' && pending > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-lime px-1.5 text-xs font-bold text-bg max-lg:absolute max-lg:right-1.5 max-lg:top-1">{pending}<span className="sr-only"> to review</span></span>}
            {href === '/check-in' && due && <span className="size-2 rounded-full bg-lime max-lg:absolute max-lg:right-3.5 max-lg:top-2"><span className="sr-only">Check-in due</span></span>}
            <LinkPending />
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomNav({ due }: { due: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.8)] pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-6">
        {ITEMS.map(({ href, label, short, icon: Icon, match }: Item) => {
          const on = isOn(path, href, match);
          return (
            <li key={href}>
              <Link href={href} aria-current={on ? 'page' : undefined} className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition active:scale-95 before:absolute before:inset-x-3 before:top-0 before:h-0.5 before:rounded-b before:bg-lime before:transition-transform ${on ? 'text-ink' : 'text-mute before:scale-x-0'}`}>
                <Icon className={`size-[22px] ${on ? 'text-lime' : ''}`} aria-hidden />{short ?? label}
                {href === '/check-in' && due && <span className="absolute right-[calc(50%-16px)] top-2.5 size-2 rounded-full bg-lime ring-2 ring-panel"><span className="sr-only">Check-in due</span></span>}<LinkPending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
