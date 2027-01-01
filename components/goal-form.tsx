'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { saveGoal } from '@/lib/actions/season';
import { useDraft } from '@/lib/use-draft';
import type { Category, Goal, GoalPrivate, GoalType } from '@/lib/types';
import { Field, FormError, Submit, useToast } from './forms';

const CATEGORIES: [Category, string, string][] = [
  ['cutting', 'Cutting', 'Lose body fat'], ['bulking', 'Bulking', 'Build muscle and strength'], ['maintenance', 'Maintenance', 'Hold weight, get fitter'],
];
const TYPES: Record<GoalType, [string, string]> = {
  weight_change: ['A target weight', 'Steady progress each week, judged as a percentage of your start.'],
  weight_range: ['A weight range', 'Stay inside the limits you set.'],
  metric: ['Strength or a measurement', 'A lift, a 5k time, waist size: anything with a number. No weigh-ins.'],
  habit: ['A weekly count', 'Runs, steps, classes or sessions. No weigh-ins.'],
};

export function GoalForm({ season, weeks, goal, body, needsReason, needsApproval }: {
  season: string; weeks: number; goal: Goal | null; body: GoalPrivate | null; needsReason: boolean; needsApproval: boolean;
}) {
  const s = (v: number | string | null | undefined) => (v == null ? '' : String(v));
  const [category, setCategory] = useState<Category>(goal?.category ?? 'cutting');
  const [type, setType] = useState<GoalType>(goal?.goal_type ?? 'weight_change');
  const [v, setV] = useState<Record<string, string>>({
    objective: s(goal?.objective), weekly_workouts: s(goal?.weekly_workouts ?? 4), nutrition_objective: s(goal?.nutrition_objective),
    start_weight: s(body?.start_weight), target_weight: s(body?.target_weight), range_min: s(body?.range_min), range_max: s(body?.range_max),
    metric_name: s(goal?.metric_name), metric_unit: s(goal?.metric_unit), metric_start: s(body?.metric_start), metric_target: s(body?.metric_target),
    habit_full: s(goal?.habit_full), habit_partial: s(goal?.habit_partial), partial_pct: s(goal?.partial_pct ?? 50), change_reason: '',
  });
  const [targets, setTargets] = useState(goal?.strength_targets.map((t) => ({ exercise: t.exercise, target_kg: s(t.target_kg) })) ?? []);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const [resumed, setResumed] = useState(false);
  const saved = { category, type, v, targets };
  const clearDraft = useDraft(`goal:${season}:${goal?.version ?? 0}`, saved, (d: typeof saved) => { setCategory(d.category); setType(d.type); setV(d.v); setTargets(d.targets); setResumed(true); });
  const input = (name: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input className="field" name={name} value={v[name]} onChange={(e) => setV({ ...v, [name]: e.target.value })} {...extra} />
  );
  const kg = (name: string, required = true) => input(name, { type: 'number', inputMode: 'decimal', step: '0.1', min: 30, max: 350, required });

  const weightType: GoalType = category === 'maintenance' ? 'weight_range' : 'weight_change';
  const options: GoalType[] = [weightType, 'metric', 'habit'];
  const chosen = options.includes(type) ? type : weightType;
  const from = Number(v.start_weight), to = Number(v.target_weight);
  const change = from && to ? ((to - from) / from) * 100 : 0;
  const limit = category === 'cutting' ? 1 : 0.5;
  const tooFast = Math.abs(change) / weeks > limit;
  const wrongWay = (category === 'cutting' && change > 0) || (category === 'bulking' && change < 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError('');
    start(async () => {
      const r = await saveGoal(season, { ...v, category, goal_type: chosen, strength_targets: targets.filter((t) => t.exercise.trim()) });
      if (r.error) return setError(r.error);
      clearDraft();
      toast(r.ok!);
      router.push('/goals');
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-8">
      {resumed && <p role="status" className="-mb-4 text-sm text-mute">Picked up where you left off. Nothing has been saved yet.</p>}
      <fieldset>
        <legend className="mb-3 text-lg font-semibold">What are you working on?</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {CATEGORIES.map(([id, name, hint]) => (
            <label key={id} className="choice"><input type="radio" name="category" className="sr-only" checked={category === id} onChange={() => setCategory(id)} />
              <span><span className="block font-semibold">{name}</span><span className="text-sm text-mute">{hint}</span></span></label>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-3 text-lg font-semibold">How should your progress be measured?</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {options.map((id) => (
            <label key={id} className="choice"><input type="radio" name="goal_type" className="sr-only" checked={chosen === id} onChange={() => setType(id)} />
              <span><span className="block font-semibold">{TYPES[id][0]}</span><span className="text-sm text-mute">{TYPES[id][1]}</span></span></label>
          ))}
        </div>
        {chosen === 'weight_change' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Starting weight (kg)" hint="Only you can see this.">{kg('start_weight')}</Field><Field label="Target weight (kg)">{kg('target_weight')}</Field></div>
            {change !== 0 && <p role="status" className={tooFast || wrongWay ? 'text-warn' : 'text-soft'}>
              {wrongWay ? `That is the wrong direction for ${category}.` : <>{Math.abs(change).toFixed(1)}% over {weeks} weeks, about {(Math.abs(to - from) / weeks).toFixed(2)} kg a week.{tooFast && ` That is faster than is healthy. Keep it under ${limit}% a week.`}</>}
            </p>}
          </>
        )}
        {chosen === 'weight_range' && <div className="grid gap-4 sm:grid-cols-3"><Field label="Current weight (kg)" hint="Optional. Only you can see this.">{kg('start_weight', false)}</Field><Field label="Lowest (kg)">{kg('range_min')}</Field><Field label="Highest (kg)" hint="Up to 5% above the lowest.">{kg('range_max')}</Field></div>}
        {chosen === 'metric' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="What you measure" hint="For example: Bench press, 5k time.">{input('metric_name', { required: true, maxLength: 40 })}</Field><Field label="Unit" hint="For example: kg, min, cm.">{input('metric_unit', { maxLength: 12 })}</Field>
            <Field label="Where you are now">{input('metric_start', { type: 'number', inputMode: 'decimal', step: '0.01', min: 0, required: true })}</Field><Field label="Where you want to be" hint="It can go up or down.">{input('metric_target', { type: 'number', inputMode: 'decimal', step: '0.01', min: 0, required: true })}</Field>
          </div>
        )}
        {chosen === 'habit' && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="What you count" hint="For example: Kilometres run.">{input('metric_name', { required: true, maxLength: 40 })}</Field>
            <Field label="Full points at">{input('habit_full', { type: 'number', inputMode: 'numeric', min: 1, max: 100, required: true })}</Field><Field label="Half points at">{input('habit_partial', { type: 'number', inputMode: 'numeric', min: 1, max: 100, required: true })}</Field>
          </div>
        )}
        {(chosen === 'weight_change' || chosen === 'metric') && (
          <Field label={`Partly achieved means at least ${v.partial_pct}% of the planned change so far`} hint="On plan earns full points. Anything between this and the plan earns partial points.">
            <input type="range" min={25} max={90} step={5} value={v.partial_pct} onChange={(e) => setV({ ...v, partial_pct: e.target.value })} className="w-full accent-lime" />
          </Field>
        )}
        <Field label="Your objective in your own words" hint="Your administrator can see this. Others see it only if you share your stats.">{input('objective', { required: true, minLength: 3, maxLength: 200 })}</Field>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-3 text-lg font-semibold">Weekly targets</legend>
        <div className="grid gap-4 sm:grid-cols-[11rem_1fr]">
          <Field label="Workouts a week" hint="Be realistic.">{input('weekly_workouts', { type: 'number', inputMode: 'numeric', min: 1, max: 10, required: true })}</Field>
          <Field label="Nutrition objective" hint="A simple habit you can answer yes or no to. No calorie counting needed.">{input('nutrition_objective', { required: true, minLength: 3, maxLength: 200 })}</Field>
        </div>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-3 text-lg font-semibold">Strength targets <span className="font-normal text-mute">(optional)</span></legend>
        {targets.map((t, i) => (
          <div key={i} className="grid grid-cols-[1fr_7rem_auto] gap-2">
            <input className="field" aria-label="Exercise" placeholder="Exercise" maxLength={40} value={t.exercise} onChange={(e) => setTargets(targets.map((x, n) => (n === i ? { ...x, exercise: e.target.value } : x)))} />
            <input className="field" aria-label="Target in kg" placeholder="kg" type="number" inputMode="decimal" step="0.5" min={1} max={600} required value={t.target_kg} onChange={(e) => setTargets(targets.map((x, n) => (n === i ? { ...x, target_kg: e.target.value } : x)))} />
            <button type="button" className="btn btn-quiet px-3" aria-label="Remove target" onClick={() => setTargets(targets.filter((_, n) => n !== i))}><Trash2 className="size-4" aria-hidden /></button>
          </div>
        ))}
        {targets.length < 5 && <div><button type="button" className="btn btn-plain btn-sm" onClick={() => setTargets([...targets, { exercise: '', target_kg: '' }])}><Plus className="size-4" aria-hidden />Add a lift</button></div>}
      </fieldset>

      {needsReason && <Field label="Why are you changing it?" hint={needsApproval ? 'Your administrator sees this and decides.' : 'This is kept in the league log.'}>{input('change_reason', { required: true, minLength: 3, maxLength: 200 })}</Field>}
      {error && <FormError>{error}</FormError>}
      <div><Submit pending={pending}>{needsApproval ? 'Ask for approval' : 'Save goal'}</Submit></div>
    </form>
  );
}
