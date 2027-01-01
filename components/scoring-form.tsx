'use client';

import { useState } from 'react';
import { setScoring } from '@/lib/actions/season';
import type { Scoring } from '@/lib/types';
import { ActionForm, Field, Submit } from './forms';

export function ScoringForm({ league, scoring }: { league: string; scoring: Scoring }) {
  const initial = { goal: scoring.goal_max, partial: scoring.goal_partial, workouts: scoring.workouts_max, nutrition: scoring.nutrition_max, checkin: scoring.checkin_max };
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(Object.entries(initial).map(([k, n]) => [k, String(n)])));
  const total = ['goal', 'workouts', 'nutrition', 'checkin'].reduce((n, k) => n + (Number(v[k]) || 0), 0);
  const field = (name: string, label: string, hint: string) => (
    <Field label={label} hint={hint}><input className="field" type="number" inputMode="decimal" name={name} min={0} max={100} step={0.5} required value={v[name]} onChange={(e) => setV({ ...v, [name]: e.target.value })} /></Field>
  );
  return (
    <ActionForm action={setScoring} hidden={{ league }} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {field('goal', 'Personal goal, fully achieved', 'On plan for the week.')}{field('partial', 'Personal goal, partly achieved', 'Cannot be more than full.')}
        {field('workouts', 'Planned workouts', 'Shared out by how many were done.')}{field('nutrition', 'Nutrition objective', 'Half for “mostly”.')}
        {field('checkin', 'On-time check-in', '0 when late.')}
      </div>
      <p className="num text-3xl" role="status">{total} <span className="font-sans text-base font-normal text-mute">points available each gameweek</span></p>
      <div className="flex flex-wrap gap-2"><Submit>Save scoring</Submit><button type="button" className="btn btn-quiet" onClick={() => setV({ goal: '10', partial: '5', workouts: '4', nutrition: '4', checkin: '2' })}>Use the standard 20 points</button></div>
    </ActionForm>
  );
}
