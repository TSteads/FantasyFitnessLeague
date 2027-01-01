import { Bell, LogOut, Plus, Settings, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AutoSelect } from '@/components/auto-select';
import { Avatar } from '@/components/kit';
import { LiveRefresh } from '@/components/live';
import { BottomNav, SideNav } from '@/components/nav';
import { Logo } from '@/components/trophy';
import { logout } from '@/lib/actions/auth';
import { switchLeague, viewAs } from '@/lib/actions/league';
import { getLeague, getViewer, getWaiting, rows } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  const ctx = viewer.current ? await getLeague() : null;
  const waiting = ctx?.isAdmin ? await getWaiting() : null;
  const pending = waiting ? waiting.checkins + waiting.goals + waiting.members : 0;
  let due = false;
  if (ctx?.openWeek && ctx.inSeason && !ctx.league.is_demo) {
    const db = await createClient();
    due = (await rows(db.from('checkins').select('id').eq('gameweek_id', ctx.openWeek.id).eq('user_id', viewer.userId))).length === 0;
  }
  const admin = Boolean(ctx?.isAdmin);
  const options = viewer.leagues.filter((l) => !l.pending);

  return (
    <div className="md:grid md:grid-cols-[88px_1fr] lg:grid-cols-[232px_1fr]">
      <LiveRefresh />
      <a href="#main" className="btn btn-primary fixed left-4 top-2 z-50 -translate-y-20 focus:translate-y-0">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-line bg-linear-to-b from-panel to-bg px-3 py-5 [scrollbar-width:none] md:flex">
        <Link href="/home" aria-label="Fantasy Fitness League, home" className="mb-7 flex items-center gap-3 max-lg:justify-center lg:px-3"><Logo /><span className="hidden font-display lg:block text-[19px] font-semibold leading-[1.05]">Fantasy<br />Fitness League</span></Link>
        <SideNav admin={admin} pending={pending} due={due} />
        <div className="mt-auto grid gap-1 border-t border-line pt-3">
          <Link href="/settings" className="flex items-center rounded-lg font-medium text-mute transition-colors hover:bg-raised/60 hover:text-ink max-lg:flex-col max-lg:gap-1 max-lg:px-1 max-lg:py-2 max-lg:text-[11px] lg:h-11 lg:gap-3 lg:px-3"><Settings className="size-5" aria-hidden />Settings</Link>
          <form action={logout}><button className="w-full flex items-center rounded-lg font-medium text-mute transition-colors hover:bg-raised/60 hover:text-ink max-lg:flex-col max-lg:gap-1 max-lg:px-1 max-lg:py-2 max-lg:text-[11px] lg:h-11 lg:gap-3 lg:px-3"><LogOut className="size-5" aria-hidden />Log out</button></form>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-line bg-bg/95 shadow-[0_8px_20px_-16px_rgb(0_0_0/0.9)]">
          <div className="mx-auto flex h-16 max-w-6xl 2xl:max-w-[82rem] 3xl:max-w-[100rem] 4xl:max-w-[120rem] items-center gap-2 px-4 sm:px-6 lg:px-8">
            <Link href="/home" aria-label="Home" className="shrink-0 md:hidden"><Logo className="size-8" /></Link>
            {ctx && <AutoSelect action={switchLeague} name="league" value={ctx.league.id} label="Current league" tall className="flex-1 sm:max-w-64">{options.map((o) => <option key={o.league.id} value={o.league.id}>{o.league.name}</option>)}</AutoSelect>}
            <div className="ml-auto flex shrink-0 items-center sm:gap-1">
              <Link href="/leagues" aria-label="Your leagues: create, join or switch" title="Your leagues" className="grid size-10 place-items-center rounded-lg text-soft hover:bg-raised"><Plus className="size-5" aria-hidden /></Link>
              {admin && <Link href="/admin" aria-label={`Administration${pending ? `, ${pending} to review` : ''}`} className="relative grid size-10 place-items-center rounded-lg text-soft hover:bg-raised md:hidden"><ShieldCheck className="size-5" aria-hidden />{pending > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-lime" />}</Link>}
              <Link href="/notifications" aria-label={`Notifications${viewer.unread ? `, ${viewer.unread} unread` : ''}`} className="relative grid size-10 place-items-center rounded-lg text-soft hover:bg-raised"><Bell className="size-5" aria-hidden />{viewer.unread > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-lime" />}</Link>
              <Link href="/settings" aria-label="Your settings" className="ml-1 max-sm:hidden"><Avatar person={viewer.me} /></Link>
            </div>
          </div>
          {ctx?.league.is_demo && (
            <div className="border-t border-line bg-raised">
              <div className="mx-auto flex max-w-6xl 2xl:max-w-[82rem] 3xl:max-w-[100rem] 4xl:max-w-[120rem] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
                <p className="text-sm"><strong>Demo league.</strong> Fictional players, only visible to you.</p>
                <div className="flex items-center gap-2 text-sm sm:ml-auto"><span className="text-mute">Viewing as</span>
                  <AutoSelect action={viewAs} name="player" value={ctx.subjectId} label="View as" className="w-44">{ctx.demoPlayers.map((id) => <option key={id} value={id}>{ctx.people[id].display_name}</option>)}</AutoSelect>
                </div>
              </div>
            </div>
          )}
        </header>
        <main id="main" className="mx-auto max-w-6xl 2xl:max-w-[82rem] 3xl:max-w-[100rem] 4xl:max-w-[120rem] px-4 pb-28 pt-7 sm:px-6 md:pb-14 lg:px-8">{children}</main>
      </div>
      <BottomNav due={due} />
    </div>
  );
}
