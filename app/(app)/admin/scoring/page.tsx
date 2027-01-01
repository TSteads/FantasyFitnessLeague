import type { Metadata } from 'next';
import { ScoringForm } from '@/components/scoring-form';
import { Card } from '@/components/ui';
import { requireAdmin, rows } from '@/lib/data';
import { dateTime, pts } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Scoring } from '@/lib/types';

export const metadata: Metadata = { title: 'Scoring' };

export default async function AdminScoring() {
  const { league, gameweeks } = await requireAdmin();
  const db = await createClient();
  const configs = await rows<Scoring & { created_at: string }>(db.from('scoring_configs').select('*').eq('league_id', league.id).order('created_at', { ascending: false }));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
      <Card title="Weekly points"><p className="mb-5 text-mute">Set a category to 0 to leave it out. Changes apply to gameweeks that have not opened yet, so past results never move.</p><ScoringForm key={configs[0].id} league={league.id} scoring={configs[0]} /></Card>
      <Card title="Scoring history" flush>
        <ul>{configs.map((c) => {
          const used = gameweeks.filter((g) => g.scoring_config_id === c.id).map((g) => g.number);
          return <li key={c.id} className="border-t border-line px-4 py-3 sm:px-5"><p className="font-medium">{pts(c.total)} points: {pts(c.goal_max)} goal, {pts(c.workouts_max)} workouts, {pts(c.nutrition_max)} nutrition, {pts(c.checkin_max)} check-in</p>
            <p className="text-sm text-mute">{dateTime(c.created_at, league.timezone)}{used.length > 0 && `. Used in gameweek${used.length > 1 ? `s ${used[0]} to ${used.at(-1)}` : ` ${used[0]}`}`}</p></li>;
        })}</ul>
      </Card>
    </div>
  );
}
