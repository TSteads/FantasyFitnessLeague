import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckinForm } from '@/components/checkin-form';
import { Countdown } from '@/components/countdown';
import { ConfirmButton, Field } from '@/components/forms';
import { Breakdown, Card, Empty, More, Notice, PageHead } from '@/components/ui';
import { requestReopen } from '@/lib/actions/player';
import { getCheckins, getLeague, getScoring, one, rows } from '@/lib/data';
import { dateTime, flagText, levelName, pts } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Checkin, CheckinPrivate, Goal, StrengthLog } from '@/lib/types';

export const metadata: Metadata = { title: 'Check-in' };

export default async function CheckIn({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const ctx = await getLeague();
  const { season, openWeek, league, nowMs, subjectId } = ctx;
  const { edit } = await searchParams;
  const history = <Link href="/check-in/history" className="btn btn-plain">Past check-ins</Link>;
  if (!season || season.status !== 'active' || !ctx.inSeason) {
    return <><PageHead title="Check-in">{season && history}</PageHead><Card>
      {season?.status === 'setup' ? <Empty title={`${season.name} has not started`} action={<Link href="/goals" className="btn btn-primary">Your goal</Link>}>Check-ins open with the first gameweek. Make sure your goal is set.</Empty>
        : <Empty title={season?.status === 'active' ? 'You are not playing this season' : 'No season is running'}>You can check in once you have entered a season and it has started.</Empty>}</Card></>;
  }
  const db = await createClient();
  const mine = await getCheckins(subjectId, season.id);
  // A reopened check-in from an earlier gameweek comes first, because its window is short.
  const reopened = mine.find((c) => c.status === 'reopened' && c.reopen_until && Date.parse(c.reopen_until) > nowMs);
  const week = ctx.gameweeks.find((g) => g.id === reopened?.gameweek_id) ?? openWeek;
  const waiting = ctx.waitingWeeks.filter((g) => g.id !== week?.id);
  const waitingNote = waiting.length > 0 && <Notice>Gameweek {waiting.map((g) => g.number).join(' and ')} is waiting for an administrator to confirm the results.</Notice>;
  if (!week) {
    return <><PageHead title="Check-in">{history}</PageHead>{waitingNote}<Card>
      <Empty title={ctx.nextWeek ? `Gameweek ${ctx.nextWeek.number} opens ${dateTime(ctx.nextWeek.starts_at, league.timezone)}` : 'Every gameweek is complete'}>{ctx.nextWeek ? 'Come back then to log your week.' : 'The season wraps up once the last results are confirmed.'}</Empty>
      {ctx.nextWeek && <Countdown to={ctx.nextWeek.starts_at} now={nowMs} className="text-5xl" />}</Card></>;
  }
  const current = mine.find((c) => c.gameweek_id === week.id) ?? null;
  const late = Date.parse(week.deadline_at) < nowMs;
  const deadline = reopened?.reopen_until ?? (late ? week.closes_at : week.deadline_at);
  const canEdit = Boolean(reopened) || (!current && week.status === 'open') || (current?.status === 'submitted' && !late);
  const showForm = canEdit && !league.is_demo && (!current || edit === '1' || Boolean(reopened));
  const scoring = (await getScoring(week.scoring_config_id))!;

  return (
    <>
      <PageHead title={`Gameweek ${week.number}`} sub={reopened ? 'Reopened for changes' : late ? 'Late window' : `Closes ${dateTime(week.deadline_at, league.timezone)}`}>{history}</PageHead>
      {waitingNote}
      {reopened && <Notice tone="warn">Your check-in was reopened{reopened.reopen_reason && `: “${reopened.reopen_reason}”`}. Save your changes before the time runs out.</Notice>}
      {late && !reopened && !current && <Notice tone="warn">The deadline has passed. You can still submit, without the points for checking in on time.</Notice>}
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_280px]">
        <div className="order-2 min-w-0 lg:order-1">
          {showForm ? await (async () => {
            const [[goal], body, lifts, names, photos] = await Promise.all([
              rows<Goal>(db.from('goals').select('*').eq('season_id', season.id).eq('user_id', ctx.userId).in('status', ['active', 'superseded']).lte('effective_from', week.number).order('version', { ascending: false }).limit(1)),
              current ? one<CheckinPrivate>(db.from('checkin_private').select('*').eq('checkin_id', current.id).maybeSingle()) : null,
              current ? rows<StrengthLog>(db.from('strength_logs').select('*').eq('checkin_id', current.id)) : [],
              rows<StrengthLog>(db.from('strength_logs').select('exercise').eq('user_id', ctx.userId).limit(50)),
              current ? rows(db.from('checkin_photos').select('id').eq('checkin_id', current.id)) : [],
            ]);
            return <CheckinForm gameweek={{ id: week.id, number: week.number }} userId={ctx.userId} goal={goal} previous={current} body={body} lifts={lifts} suggestions={names.map((n) => n.exercise)} photoCount={photos.length} />;
          })() : current ? <Submitted checkin={current} canEdit={canEdit && !league.is_demo} demo={league.is_demo} scoring={scoring} />
            : <Card><Empty title={league.is_demo ? `${ctx.subject.display_name} has not checked in yet` : 'This gameweek is closed'}>{league.is_demo ? 'Demo players cannot submit. Create your own league to try a real check-in.' : 'You did not check in, so this gameweek scores 0 points.'}</Empty></Card>}
        </div>
        <aside aria-label="Your check-in so far" className="card order-1 p-5 lg:order-2">
          <p className="text-mute">{reopened ? 'Time left to change it' : late ? 'Late window closes in' : 'Time left'}</p>
          <Countdown to={deadline} now={nowMs} className="mt-2.5 text-4xl" />
          <p className="mt-4 border-t border-line pt-4"><span className="text-mute">Status </span><strong>{!current ? 'Not submitted' : current.status === 'reopened' ? 'Open for changes' : current.status === 'approved' ? 'Approved' : 'Submitted, awaiting review'}</strong></p>
        </aside>
      </div>
    </>
  );
}

function Submitted({ checkin: c, canEdit, demo, scoring }: { checkin: Checkin; canEdit: boolean; demo: boolean; scoring: { goal_max: number; workouts_max: number; nutrition_max: number; checkin_max: number } }) {
  return (
    <Card title={c.status === 'approved' ? 'Your score' : 'Provisional score'} action={<More href="/check-in/history">Details</More>}>
      <p className="num mb-6 mt-2 origin-left animate-pop text-7xl">{pts(c.provisional.total)}<span className="text-3xl text-mute"> / {pts(c.provisional.max)}</span></p>
      <Breakdown points={c.provisional} max={{ goal: scoring.goal_max, workouts: scoring.workouts_max, nutrition: scoring.nutrition_max, checkin: scoring.checkin_max }} />
      <p className="mt-5 text-soft">Personal goal: {levelName[c.goal_result].toLowerCase()}.</p>
      {c.flags.map((f) => <p key={f} className="mt-1 text-warn">{flagText[f]}.</p>)}
      {c.reopen_requested_at && <p className="mt-4 rounded-lg bg-raised px-3 py-2.5">You asked for changes: “{c.reopen_reason}”. An administrator will look at it.</p>}
      {!demo && <div className="mt-6">
        {canEdit ? <Link href="/check-in?edit=1" className="btn btn-plain">Edit check-in</Link>
          : !c.reopen_requested_at && <ConfirmButton action={requestReopen} hidden={{ id: c.id }} label="Ask to change it" title="Ask to change your check-in" body="An administrator can reopen it for a limited time. The original stays on record." confirm="Send request"><Field label="What needs changing?"><textarea className="field" name="reason" rows={2} required minLength={3} maxLength={300} /></Field></ConfirmButton>}
      </div>}
    </Card>
  );
}
