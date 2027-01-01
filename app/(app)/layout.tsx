import { Bell, LogOut, Plus, Settings, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AutoSelect } from '@/components/auto-select';
import { Avatar } from '@/components/kit';
import { BottomNav, SideNav } from '@/components/nav';
import { Logo } from '@/components/trophy';
import { logout } from '@/lib/actions/auth';
import { switchLeague, viewAs } from '@/lib/actions/league';
import { getLeague, getViewer, rows } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import type { Checkin } from '@/lib/types';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  const ctx = viewer.current ? await getLeague() : null;
  let pending = 0;
  let due = false;
  if (ctx?.season?.status === 'active') {
    const db = await createClient();
    if (ctx.isAdmin) {
      // Only what this administrator can act on: someone else reviews their own check-in when there is another administrator.
      const otherAdmins = ctx.members.some((m) => m.status === 'active' && m.role !== 'member' && m.user_id !== viewer.userId);
      const [checkins, goals] = await Promise.all([
        rows<Pick<Checkin, 'user_id' | 'status' | 'reopen_requested_at'>>(db.from('checkins').select('user_id, status, reopen_requested_at').eq('season_id', ctx.season.id)),
        rows(db.from('goals').select('id').eq('season_id', ctx.season.id).eq('status', 'pending')),
      ]);
      pending = goals.length + checkins.filter((c) => (c.status === 'submitted' || c.reopen_requested_at) && !(otherAdmins && c.user_id === viewer.userId)).length;
    }
    if (ctx.openWeek && ctx.inSeason && !ctx.league.is_demo) due = (await rows(db.from('checkins').select('id').eq('gameweek_id', ctx.openWeek.id).eq('user_id', viewer.userId))).length === 0;
  }
  if (ctx?.isAdmin) pending += ctx.members.filter((m) => m.status === 'pending').length;
  const admin = Boolean(ctx?.isAdmin);
  const options = viewer.leagues.filter((l) => !l.pending);

  return (
    <div className="md:grid md:grid-cols-[232px_1fr]">
      <a href="#main" className="btn btn-primary fixed left-4 top-2 z-50 -translate-y-20 focus:translate-y-0">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-panel px-3 py-5 md:flex">
        <Link href="/home" className="mb-7 flex items-center gap-3 px-3"><Logo /><span className="font-display text-[19px] font-semibold leading-[1.05]">Fantasy<br />Fitness League</span></Link>
        <SideNav admin={admin} pending={pending} due={due} />
        <div className="mt-auto grid gap-1 border-t border-line pt-3">
          <Link href="/settings" className="flex h-11 items-center gap-3 rounded-lg px-3 font-medium text-mute hover:bg-raised/60 hover:text-ink"><Settings className="size-5" aria-hidden />Settings</Link>
          <form action={logout}><button className="flex h-11 w-full items-center gap-3 rounded-lg px-3 font-medium text-mute hover:bg-raised/60 hover:text-ink"><LogOut className="size-5" aria-hidden />Log out</button></form>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-line bg-bg">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6 lg:px-8">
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
              <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
                <p className="text-sm"><strong>Demo league.</strong> Fictional players, only visible to you.</p>
                <div className="flex items-center gap-2 text-sm sm:ml-auto"><span className="text-mute">Viewing as</span>
                  <AutoSelect action={viewAs} name="player" value={ctx.subjectId} label="View as" className="w-44">{ctx.demoPlayers.map((id) => <option key={id} value={id}>{ctx.people[id].display_name}</option>)}</AutoSelect>
                </div>
              </div>
            </div>
          )}
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 pb-28 pt-7 sm:px-6 md:pb-14 lg:px-8">{children}</main>
      </div>
      <BottomNav due={due} />
    </div>
  );
}
