import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { GoalForm } from '@/components/goal-form';
import { Card, Notice, PageHead } from '@/components/ui';
import { getLeague, one, rows } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import type { Goal, GoalPrivate } from '@/lib/types';

export const metadata: Metadata = { title: 'Set your goal' };

export default async function EditGoal() {
  const ctx = await getLeague();
  const { season } = ctx;
  if (ctx.league.is_demo || !season || (season.status !== 'setup' && !(season.status === 'active' && ctx.inSeason))) redirect('/goals');
  const db = await createClient();
  const [goal] = await rows<Goal>(db.from('goals').select('*').eq('season_id', season.id).eq('user_id', ctx.userId).eq('status', 'active'));
  const body = goal ? await one<GoalPrivate>(db.from('goal_private').select('*').eq('goal_id', goal.id).maybeSingle()) : null;
  const played = ctx.gameweeks.filter((g) => g.status !== 'scheduled').length;
  const running = season.status === 'active';
  const needsApproval = running && played > season.review_weeks;
  if (running && played >= season.weeks) redirect('/goals');
  return (
    <div className="max-w-3xl">
      <PageHead title={goal ? 'Change your goal' : 'Set your goal'} sub={`${season.name}, ${season.weeks} weeks`} />
      {running && <Notice tone={needsApproval ? 'warn' : 'info'}>{needsApproval ? 'The review period is over, so an administrator has to approve this change.' : `You can adjust your goal freely until gameweek ${season.review_weeks} ends.`} The new goal counts from gameweek {played + 1}. Past scores stay the same.</Notice>}
      <Card><GoalForm season={season.id} weeks={season.weeks - (running ? played : 0)} goal={goal ?? null} body={body} needsReason={running} needsApproval={needsApproval} /></Card>
    </div>
  );
}
