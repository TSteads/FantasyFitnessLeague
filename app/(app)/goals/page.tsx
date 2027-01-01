import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, ConfirmButton, Submit } from '@/components/forms';
import { Card, CategoryTag, Empty, More, Notice, PageHead } from '@/components/ui';
import { leaveSeason, withdrawGoalRequest } from '@/lib/actions/season';
import { getLeague, getProgress, rows } from '@/lib/data';
import { date, goalRule, goalTypeName, plural } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Goal } from '@/lib/types';

export const metadata: Metadata = { title: 'Your goal' };

const kg = (n: number | null) => `${n} kg`;

export default async function Goals() {
  const ctx = await getLeague();
  const { season } = ctx;
  if (!season || season.status === 'completed' || season.status === 'cancelled') return <><PageHead title="Your goal" /><Card><Empty title="No season to prepare for">You set your goal when an administrator creates the next season.</Empty></Card></>;
  const db = await createClient();
  const [goals, progress] = await Promise.all([
    rows<Goal>(db.from('goals').select('*').eq('season_id', season.id).eq('user_id', ctx.subjectId).order('version', { ascending: false })),
    getProgress(ctx.subjectId, season.id),
  ]);
  const goal = goals.find((g) => g.status === 'active');
  const pending = goals.find((g) => g.status === 'pending');
  const played = ctx.gameweeks.filter((g) => g.status !== 'scheduled').length;
  const setup = season.status === 'setup';
  const w = progress.weight_goal;
  if (!goal) {
    return <><PageHead title="Your goal" /><Card><Empty title={setup ? `Enter ${season.name}` : 'You are not playing this season'} action={setup && !ctx.league.is_demo && <Link href="/goals/edit" className="btn btn-primary">Set your goal</Link>}>
      {setup ? 'Choose your category, what you want to achieve and your weekly targets. Setting a goal enters you into the season.' : 'The season started without a goal from you. You can enter the next one.'}</Empty></Card></>;
  }
  const rule = goalRule(goal);
  const facts: [string, React.ReactNode][] = [
    ['Measured by', goalTypeName[goal.goal_type]],
    ...(goal.goal_type === 'weight_change' && w ? [['Plan', `${kg(w.start)} to ${kg(w.target)} by gameweek ${season.weeks}`] as [string, string]] : []),
    ...(goal.goal_type === 'weight_range' && w ? [['Range', `${kg(w.min)} to ${kg(w.max)}`] as [string, string]] : []),
    ...(goal.goal_type === 'metric' ? [['Measuring', `${goal.metric_name}${goal.metric_unit ? ` (${goal.metric_unit})` : ''}, ${Math.abs(goal.change_pct ?? 0)}% ${(goal.change_pct ?? 0) < 0 ? 'down' : 'up'}`] as [string, string]] : []),
    ['Full points', rule.full], ['Partial points', rule.partial],
    ['Workouts', `${goal.weekly_workouts} a week`], ['Nutrition', goal.nutrition_objective],
    ...goal.strength_targets.map((t) => [t.exercise, `${t.target_kg} kg`] as [string, string]),
  ];
  const editable = !ctx.league.is_demo && (setup || (ctx.inSeason && played < season.weeks));
  return (
    <div className="max-w-3xl">
      <PageHead title="Your goal" sub={season.name}>{editable && !pending && <Link href="/goals/edit" className="btn btn-plain">Change goal</Link>}</PageHead>
      {pending && <Notice tone="warn"><p className="font-semibold">A change is waiting for your administrator</p><p className="mt-1 text-soft">{pending.objective}. Until it is approved, the goal below counts.</p>
        {!ctx.league.is_demo && <ActionForm action={withdrawGoalRequest} hidden={{ id: pending.id }} className="mt-3"><Submit className="btn-plain btn-sm">Withdraw request</Submit></ActionForm>}</Notice>}
      <Card>
        <CategoryTag category={goal.category} />
        <p className="mt-2 font-display text-3xl font-semibold leading-tight">{goal.objective}</p>
        <dl className="mt-6 grid gap-x-6 sm:grid-cols-[10rem_1fr]">
          {facts.map(([k, v], i) => <div key={i} className="contents"><dt className="border-line pt-3 text-mute sm:border-t sm:py-3">{k}</dt><dd className="border-b border-line pb-3 sm:border-b-0 sm:border-t sm:py-3">{v}</dd></div>)}
        </dl>
      </Card>
      <p className="mt-4 text-mute">{setup ? 'You can change this freely until the season starts.' : played <= season.review_weeks ? `Changes are free until gameweek ${season.review_weeks} ends. After that an administrator has to approve them.` : 'Goals are locked. An administrator can approve a change.'}</p>
      {setup && !ctx.league.is_demo && <div className="mt-4"><ConfirmButton action={leaveSeason} hidden={{ id: season.id }} danger className="btn-quiet btn-sm -ml-3" label="Withdraw from this season" title={`Withdraw from ${season.name}?`} body="Your goal is deleted. You can enter again until the season starts." confirm="Withdraw" /></div>}
      {goals.length > 1 && (
        <Card title="Earlier versions" className="mt-6" flush action={<More href="/check-in/history">Check-in history</More>}>
          <ul>{goals.filter((g) => g !== goal && g !== pending).map((g) => (
            <li key={g.id} className="border-t border-line px-4 py-3 sm:px-5"><p>{g.objective}</p>
              <p className="text-sm text-mute">{g.status === 'rejected' ? 'Not approved' : `Counted from gameweek ${g.effective_from}`}, set {date(g.created_at)}, {plural(g.weekly_workouts, 'workout')} a week{g.change_reason && `. Reason: ${g.change_reason}`}</p></li>
          ))}</ul>
        </Card>
      )}
    </div>
  );
}
