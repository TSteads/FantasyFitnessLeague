import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, ConfirmButton, Field, Submit } from '@/components/forms';
import { Avatar } from '@/components/kit';
import { ScrollStrip } from '@/components/scroll-strip';
import { Card, CategoryTag, Empty, Notice } from '@/components/ui';
import { approveAll, approveCheckin, correctCheckin, reopenCheckin } from '@/lib/actions/season';
import { requireAdmin, rows } from '@/lib/data';
import { dateTime, flagText, levelName, pts, signed } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Checkin, Goal } from '@/lib/types';

export const metadata: Metadata = { title: 'Review check-ins' };

export default async function Review({ searchParams }: { searchParams: Promise<{ gw?: string }> }) {
  const ctx = await requireAdmin();
  const { season, gameweeks, people, league } = ctx;
  if (!season || season.status === 'setup') return <Card><Empty title="Nothing to review yet" action={<Link href="/admin/season" className="btn btn-primary">{season ? 'Prepare the season' : 'Create a season'}</Link>}>Check-ins appear here once a season is running.</Empty></Card>;
  const started = gameweeks.filter((g) => g.status !== 'scheduled' && g.status !== 'cancelled');
  if (!started.length) return <Card><Empty title={`${season.name} starts ${dateTime(gameweeks[0].starts_at, league.timezone)}`}>Check-ins appear here from then on.</Empty></Card>;
  const { gw } = await searchParams;
  const week = started.find((g) => String(g.number) === gw) ?? ctx.waitingWeeks[0] ?? ctx.openWeek ?? started.at(-1)!;
  const db = await createClient();
  const [checkins, goals] = await Promise.all([
    rows<Checkin>(db.from('checkins').select('*').eq('gameweek_id', week.id)),
    rows<Goal>(db.from('goals').select('*').eq('season_id', season.id)),
  ]);
  const otherAdmins = ctx.members.some((m) => m.status === 'active' && m.role !== 'member' && m.user_id !== ctx.userId);
  const open = checkins.filter((c) => c.status === 'submitted' && !c.reopen_requested_at && !(c.user_id === ctx.userId && otherAdmins));
  const missing = ctx.players.filter((p) => p.status === 'active' && !checkins.some((c) => c.user_id === p.user_id));
  const order = { submitted: 0, reopened: 1, approved: 2 };
  const live = season.status === 'active';
  const STATUS = { open: 'Open', closed: 'Closed, awaiting confirmation', confirmed: 'Confirmed', scheduled: 'Scheduled', cancelled: 'Cancelled' };
  return (
    <>
      <ScrollStrip label="Gameweek" current={week.number} className="mb-5 flex gap-1.5 pb-1">
        {started.map((g) => <Link key={g.id} href={`/admin?gw=${g.number}`} aria-current={g.id === week.id ? 'page' : undefined} className={`num grid h-10 min-w-10 shrink-0 place-items-center rounded-lg px-2 text-lg ${g.id === week.id ? 'bg-lime text-bg' : g.status === 'closed' ? 'border border-warn/60 text-ink' : 'border border-line text-soft hover:bg-raised'}`}><span className="sr-only">Gameweek </span>{g.number}</Link>)}
      </ScrollStrip>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-2xl">Gameweek {week.number}</h2><p className="mt-1.5 text-mute">{STATUS[week.status]}. {week.status === 'open' ? `Deadline ${dateTime(week.deadline_at, league.timezone)}` : week.status === 'closed' ? 'Results confirm themselves once every check-in is approved.' : ''}</p></div>
        {open.length > 0 && live && <ActionForm action={approveAll} hidden={{ id: week.id }}><Submit>Approve all ({open.length})</Submit></ActionForm>}
      </div>
      {league.auto_approve && live && <Notice>Check-ins are approved automatically after the deadline. You can still correct or reopen them here.</Notice>}
      <div className="grid gap-3">
        {[...checkins].sort((a, b) => order[a.status] - order[b.status]).map((c) => {
          const goal = goals.find((g) => g.id === c.goal_id)!;
          const person = people[c.user_id];
          const own = c.user_id === ctx.userId;
          const blocked = own && otherAdmins;
          const facts: [string, string, number][] = [
            ['Personal goal', `${levelName[c.goal_result]}${c.goal_progress_pct != null ? `, ${goal.goal_type === 'habit' ? `${c.habit_count} of ${goal.habit_full}` : `${pts(c.goal_progress_pct)}% there`}` : ''}`, c.provisional.goal],
            ['Workouts', `${c.workouts_done} of ${c.workouts_planned}`, c.provisional.workouts], ['Nutrition', levelName[c.nutrition], c.provisional.nutrition], ['On time', c.is_late ? 'Late' : 'Yes', c.provisional.checkin],
          ];
          return (
            <article key={c.id} className="card p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <Avatar person={person} size="md" />
                <div className="min-w-0 flex-1"><h3 className="truncate text-xl">{person?.display_name}</h3><div className="mt-1 flex flex-wrap gap-x-3 text-sm text-mute"><CategoryTag category={goal.category} /><span>{dateTime(c.submitted_at, league.timezone)}</span></div></div>
                <p className="num text-4xl">{pts(c.provisional.total)}</p>
              </div>
              <p className="mt-3 text-soft">{goal.objective}{c.weight_change_pct != null && goal.goal_type === 'weight_change' && ` (${signed(c.weight_change_pct)}% body weight since the start)`}</p>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 sm:grid-cols-4">{facts.map(([k, v, p]) => <div key={k}><dt className="text-sm text-mute">{k}, {pts(p)} pts</dt><dd>{v}</dd></div>)}</dl>
              {c.flags.map((f) => <p key={f} className="mt-3 text-warn">{flagText[f]}.</p>)}
              {c.reopen_requested_at && <p className="mt-3 rounded-lg border border-warn/40 bg-warn/8 px-3 py-2.5"><strong>Asked to change it:</strong> {c.reopen_reason}</p>}
              {live && !blocked && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {c.status === 'submitted' && <ActionForm action={approveCheckin} hidden={{ id: c.id }}><Submit className="btn-primary btn-sm">Approve</Submit></ActionForm>}
                  {c.status === 'approved' && <span className="mr-1 text-up">Approved</span>}
                  {c.status === 'approved' && c.reopen_requested_at && <ActionForm action={approveCheckin} hidden={{ id: c.id, done: 'Request declined' }}><Submit className="btn-plain btn-sm">Decline request</Submit></ActionForm>}
                  {c.status === 'reopened' && <span className="mr-1 text-warn">Open for changes until {dateTime(c.reopen_until!, league.timezone)}</span>}
                  {week.status !== 'confirmed' && c.status !== 'reopened' && !person?.is_demo && (
                    <ConfirmButton action={reopenCheckin} hidden={{ id: c.id }} className="btn-plain btn-sm" label="Reopen" title={`Reopen ${person?.display_name}'s check-in?`} body="They can change their answers for a limited time. You approve it again afterwards." confirm="Reopen">
                      <Field label="For how long"><select className="field" name="hours" defaultValue="24"><option value="6">6 hours</option><option value="24">24 hours</option><option value="48">2 days</option></select></Field>
                      <Field label="Message to the player" hint="Optional"><input className="field" name="reason" maxLength={300} /></Field>
                    </ConfirmButton>
                  )}
                  <ConfirmButton action={correctCheckin} hidden={{ id: c.id }} className="btn-plain btn-sm" label="Correct" title={`Correct ${person?.display_name}'s result`} body={week.status === 'confirmed' ? 'These results are confirmed. Saving updates the tables, fixtures and awards.' : 'Saving also approves the check-in.'} confirm="Save correction">
                    <div className="grid grid-cols-2 gap-3">
                      <Field label={`Workouts (of ${c.workouts_planned})`}><input className="field" type="number" name="workouts" min={0} max={21} required defaultValue={c.workouts_done} /></Field>
                      <Field label="Submitted"><select className="field" name="on_time" defaultValue={String(!c.is_late)}><option value="true">On time</option><option value="false">Late</option></select></Field>
                      <Field label="Nutrition"><select className="field" name="nutrition" defaultValue={c.nutrition}><option value="full">Met</option><option value="partial">Mostly</option><option value="none">Not met</option></select></Field>
                      <Field label="Personal goal"><select className="field" name="goal_result" defaultValue={c.goal_result}><option value="full">Full</option><option value="partial">Partial</option><option value="none">None</option></select></Field>
                    </div>
                    <Field label="Reason" hint="The player sees this, and it stays in the log."><input className="field" name="reason" required minLength={3} maxLength={300} /></Field>
                  </ConfirmButton>
                </div>
              )}
              {live && blocked && <p className="mt-4 text-mute">{c.status === 'approved' ? 'Approved. ' : ''}Another administrator reviews your own check-in.</p>}
            </article>
          );
        })}
      </div>
      {!checkins.length && <Card><Empty title="No check-ins for this gameweek">{week.status === 'open' ? 'They appear here as players submit them.' : 'Everyone scored 0 points.'}</Empty></Card>}
      {missing.length > 0 && checkins.length > 0 && <p className="mt-5 text-mute">{week.status === 'open' ? 'Still to check in' : 'Did not check in'}: {missing.map((p) => people[p.user_id]?.display_name).join(', ')}.</p>}
    </>
  );
}
