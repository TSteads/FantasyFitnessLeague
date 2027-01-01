'use client';

import { Check, ImagePlus, Minus, Plus, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { addPhoto, submitCheckin } from '@/lib/actions/player';
import { shrink } from '@/lib/image';
import { createClient } from '@/lib/supabase/browser';
import { useDraft } from '@/lib/use-draft';
import type { Checkin, CheckinPrivate, Goal, Level, StrengthLog } from '@/lib/types';
import { Field, FormError, Submit, useToast } from './forms';

const STEPS = ['Training', 'Your goal', 'Extras', 'Review'];
const NUTRITION: [Level, string, string][] = [['full', 'Yes', 'Met it this week'], ['partial', 'Mostly', 'Some days slipped'], ['none', 'No', 'Not this week']];
const MEASURES = [['waist', 'Waist'], ['chest', 'Chest'], ['hips', 'Hips'], ['arm', 'Arm'], ['thigh', 'Thigh']] as const;
type Lift = { exercise: string; weight_kg: string; reps: string };

export function CheckinForm({ gameweek, userId, goal, previous, body, lifts: savedLifts, suggestions, photoCount }: {
  gameweek: { id: string; number: number }; userId: string;
  goal: Pick<Goal, 'goal_type' | 'weekly_workouts' | 'nutrition_objective' | 'metric_name' | 'metric_unit' | 'habit_full' | 'strength_targets'>;
  previous: Checkin | null; body: CheckinPrivate | null; lifts: StrengthLog[]; suggestions: string[]; photoCount: number;
}) {
  const s = (v: number | string | null | undefined) => (v == null ? '' : String(v));
  const [step, setStep] = useState(0);
  const [workouts, setWorkouts] = useState(previous?.workouts_done ?? goal.weekly_workouts);
  const [nutrition, setNutrition] = useState<Level | null>(previous?.nutrition ?? null);
  const [weight, setWeight] = useState(s(body?.weight_kg));
  const [metric, setMetric] = useState(s(body?.metric_value));
  const [habit, setHabit] = useState(s(previous?.habit_count));
  const [lifts, setLifts] = useState<Lift[]>(savedLifts.map((l) => ({ exercise: l.exercise, weight_kg: s(l.weight_kg), reps: s(l.reps) })));
  const [measures, setMeasures] = useState<Record<string, string>>(Object.fromEntries(Object.entries(body?.measurements ?? {}).map(([k, v]) => [k, s(v)])));
  const [notes, setNotes] = useState(body?.notes ?? '');
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [resumed, setResumed] = useState(false);
  const [settled, setSettled] = useState(true);
  const [pending, start] = useTransition();
  const top = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const router = useRouter();
  const previews = useMemo(() => photos.map((p) => URL.createObjectURL(p)), [photos]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p)), [previews]);

  const saved = { step, workouts, nutrition, weight, metric, habit, lifts, measures, notes };
  const clearDraft = useDraft(`checkin:${userId}:${gameweek.id}:${previous?.version ?? 0}`, saved, (d: typeof saved) => {
    setStep(d.step); setWorkouts(d.workouts); setNutrition(d.nutrition); setWeight(d.weight); setMetric(d.metric); setHabit(d.habit); setLifts(d.lifts); setMeasures(d.measures); setNotes(d.notes); setResumed(true);
  });
  // The last step's button sits where "Continue" was. It wakes up a moment later, so a double tap cannot submit unread answers.
  useEffect(() => {
    if (settled) return;
    const timer = setTimeout(() => setSettled(true), 450);
    return () => clearTimeout(timer);
  }, [settled]);

  const needsWeight = goal.goal_type === 'weight_change' || goal.goal_type === 'weight_range';
  const unit = goal.metric_unit ? ` (${goal.metric_unit})` : '';
  const measured = needsWeight ? weight : goal.goal_type === 'metric' ? metric : habit;
  const filledLifts = lifts.filter((l) => l.exercise.trim() && l.weight_kg && l.reps);
  const filledMeasures = MEASURES.filter(([k]) => measures[k]);
  const go = (n: number) => { if (n === 3) setSettled(false); setError(''); setStep(n); top.current?.scrollIntoView({ block: 'nearest' }); top.current?.focus({ preventScroll: true }); };

  const next = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 0 && !nutrition) return setError('Choose how your nutrition objective went.');
    if (step < 3) return go(step + 1);
    if (!settled || pending) return;
    setError('');
    start(async () => {
      const r = await submitCheckin(gameweek.id, {
        workouts_done: workouts, nutrition, weight_kg: weight, metric_value: metric, habit_count: habit, notes,
        measurements: Object.fromEntries(filledMeasures.map(([k]) => [k, measures[k]])), strength: filledLifts,
      });
      if (r.error) return setError(r.error);
      // The check-in is safe at this point, so a failed photo is only worth a warning.
      const storage = createClient().storage.from('progress-photos');
      for (const photo of photos) {
        try {
          const path = `${userId}/${crypto.randomUUID()}.jpg`;
          const up = await storage.upload(path, await shrink(photo, 1600), { contentType: 'image/jpeg' });
          if (up.error) throw new Error('A photo could not be uploaded.');
          const added = await addPhoto(String(r.value), path);
          if (added.error) { await storage.remove([path]); throw new Error(added.error); }
        } catch (e) { toast((e as Error).message, true); }
      }
      clearDraft();
      toast(previous ? 'Check-in updated' : 'Check-in submitted');
      router.push('/check-in');
      router.refresh();
    });
  };

  return (
    <form onSubmit={next} className="card max-w-2xl">
      <div ref={top} tabIndex={-1} className="border-b border-line px-4 py-4 outline-none sm:px-6">
        <p className="text-sm text-mute">Step {step + 1} of 4</p>
        <h2 className="mt-1.5 text-2xl">{STEPS[step]}</h2>
        <div className="mt-4 grid grid-cols-4 gap-1.5" aria-hidden>{STEPS.map((n, i) => <span key={n} className={`h-1 rounded-full ${i <= step ? 'bg-lime' : 'bg-edge'}`} />)}</div>
      </div>
      <div className="grid gap-6 px-4 py-6 sm:px-6">
        {resumed && <p role="status" className="-mb-2 text-sm text-mute">Picked up where you left off. Nothing has been sent yet.</p>}
        {step === 0 && (
          <>
            <div>
              <p className="font-medium" id="workouts-label">How many of your {goal.weekly_workouts} planned workouts did you do?</p>
              <div className="mt-4 flex items-center gap-5" role="group" aria-labelledby="workouts-label">
                <button type="button" className="btn btn-plain size-14 p-0" aria-label="One fewer" disabled={workouts <= 0} onClick={() => setWorkouts(workouts - 1)}><Minus aria-hidden /></button>
                <output className="num min-w-20 text-center text-6xl" aria-live="polite">{workouts}<span className="text-2xl text-mute"> / {goal.weekly_workouts}</span></output>
                <button type="button" className="btn btn-plain size-14 p-0" aria-label="One more" disabled={workouts >= 21} onClick={() => setWorkouts(workouts + 1)}><Plus aria-hidden /></button>
              </div>
            </div>
            <fieldset>
              <legend className="font-medium">Did you meet your nutrition objective?</legend>
              <p className="mt-1 text-mute">{goal.nutrition_objective}</p>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
                {NUTRITION.map(([id, name, hint]) => (
                  <label key={id} className="choice"><input type="radio" name="nutrition" className="sr-only" checked={nutrition === id} onChange={() => { setNutrition(id); setError(''); }} />
                    <span><span className="block font-semibold">{name}</span><span className="hidden text-sm text-mute sm:block">{hint}</span></span></label>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {step === 1 && (
          <>
            {needsWeight && <Field label="Your weight this week (kg)" hint="Private. Your administrator only sees whether you are on track."><input className="field max-w-40" type="number" inputMode="decimal" step="0.1" min={30} max={350} value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>}
            {goal.goal_type === 'metric' && <Field label={`${goal.metric_name}${unit}`} hint="Your latest result."><input className="field max-w-40" type="number" inputMode="decimal" step="0.01" min={0} value={metric} onChange={(e) => setMetric(e.target.value)} /></Field>}
            {goal.goal_type === 'habit' && <Field label={`${goal.metric_name} this week`} hint={`Your target is ${goal.habit_full}.`}><input className="field max-w-40" type="number" inputMode="numeric" min={0} max={200} value={habit} onChange={(e) => setHabit(e.target.value)} /></Field>}
            {!measured && <p className="text-mute">You can skip this, but the goal scores 0 points without it.</p>}
          </>
        )}
        {step === 2 && (
          <>
            <p className="text-mute">All optional. None of this affects your points.</p>
            <div>
              <p className="mb-2 font-medium">Lifts</p>
              <datalist id="lift-names">{[...new Set([...goal.strength_targets.map((t) => t.exercise), ...suggestions, 'Back squat', 'Bench press', 'Deadlift', 'Overhead press'])].map((n) => <option key={n} value={n} />)}</datalist>
              <div className="grid gap-2">
                {lifts.map((l, i) => {
                  const set = (k: keyof Lift, value: string) => setLifts(lifts.map((x, n) => (n === i ? { ...x, [k]: value } : x)));
                  return (
                    <div key={i} className="grid grid-cols-[1fr_4.5rem_4.5rem_2.5rem] gap-2">
                      <input className="field" list="lift-names" aria-label="Exercise" placeholder="Exercise" maxLength={40} value={l.exercise} onChange={(e) => set('exercise', e.target.value)} />
                      <input className="field" aria-label="Weight in kg" placeholder="kg" type="number" inputMode="decimal" step="0.5" min={0} max={600} value={l.weight_kg} onChange={(e) => set('weight_kg', e.target.value)} />
                      <input className="field" aria-label="Reps" placeholder="reps" type="number" inputMode="numeric" min={1} max={100} value={l.reps} onChange={(e) => set('reps', e.target.value)} />
                      <button type="button" className="grid place-items-center rounded-lg text-mute hover:text-ink" aria-label="Remove lift" onClick={() => setLifts(lifts.filter((_, n) => n !== i))}><Trash2 className="size-4" aria-hidden /></button>
                    </div>
                  );
                })}
                {lifts.length < 10 && <div><button type="button" className="btn btn-plain btn-sm" onClick={() => setLifts([...lifts, { exercise: '', weight_kg: '', reps: '' }])}><Plus className="size-4" aria-hidden />Add a lift</button></div>}
              </div>
            </div>
            {!needsWeight && <Field label="Weight (kg)" hint="Private. Only for your own chart."><input className="field max-w-40" type="number" inputMode="decimal" step="0.1" min={30} max={350} value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>}
            <details className="group" open={filledMeasures.length > 0}>
              <summary className="font-medium">Body measurements (cm)</summary>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">{MEASURES.map(([k, name]) => <Field key={k} label={name}><input className="field" type="number" inputMode="decimal" step="0.1" min={10} max={300} value={measures[k] ?? ''} onChange={(e) => setMeasures({ ...measures, [k]: e.target.value })} /></Field>)}</div>
            </details>
            <div>
              <p className="font-medium">Progress photos</p>
              <p className="mb-3 text-sm text-mute">Private unless you change your privacy settings. Location data is removed.</p>
              <div className="flex flex-wrap gap-3">
                {previews.map((src, i) => (
                  <span key={src} className="relative size-24 overflow-hidden rounded-xl bg-raised">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`Selected photo ${i + 1}`} className="size-full object-cover" />
                    <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos(photos.filter((_, n) => n !== i))} className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-bg/85"><X className="size-4" aria-hidden /></button>
                  </span>
                ))}
                {photos.length + photoCount < 4 && (
                  <label className="grid size-24 place-items-center rounded-xl border border-dashed border-edge text-mute hover:border-mute hover:text-ink has-focus-visible:outline-2 has-focus-visible:outline-lime">
                    <span className="grid justify-items-center gap-1 text-sm"><ImagePlus className="size-5" aria-hidden />Add</span>
                    <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { setPhotos([...photos, ...Array.from(e.target.files ?? [])].slice(0, 4 - photoCount)); e.target.value = ''; }} />
                  </label>
                )}
              </div>
            </div>
            <Field label="Notes" hint="Only you can read these."><textarea className="field" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </>
        )}
        {step === 3 && (
          <>
            <dl className="grid">
              {([
                ['Workouts', `${workouts} of ${goal.weekly_workouts}`, 0], ['Nutrition', nutrition === 'full' ? 'Met' : nutrition === 'partial' ? 'Mostly met' : 'Not met', 0],
                [needsWeight ? 'Weight' : goal.metric_name ?? 'Goal', measured ? `${measured}${needsWeight ? ' kg' : goal.goal_type === 'metric' ? ` ${goal.metric_unit ?? ''}` : ` of ${goal.habit_full}`}` : 'Skipped, scores 0', 1],
                ['Extras', [filledLifts.length && `${filledLifts.length} lifts`, filledMeasures.length && `${filledMeasures.length} measurements`, photos.length && `${photos.length} photos`, notes && 'notes'].filter(Boolean).join(', ') || 'None', 2],
              ] as [string, string, number][]).map(([k, v, target]) => (
                <div key={k} className="flex items-center gap-4 border-b border-line py-3">
                  <dt className="w-28 shrink-0 text-mute">{k}</dt><dd className="min-w-0 flex-1 font-medium">{v}</dd>
                  <button type="button" className="link text-sm" onClick={() => go(target)}>Edit<span className="sr-only"> {k}</span></button>
                </div>
              ))}
            </dl>
            <p className="text-mute">You can edit this until the deadline. Your points are worked out when you submit, and become final once your league confirms the gameweek.</p>
          </>
        )}
        {error && <FormError>{error}</FormError>}
      </div>
      <div className="flex justify-between gap-3 border-t border-line px-4 py-4 sm:px-6">
        {step > 0 ? <button type="button" className="btn btn-quiet" onClick={() => go(step - 1)} disabled={pending}>Back</button> : <span />}
        <Submit pending={pending} disabled={!settled}>{step < 3 ? 'Continue' : <><Check className="size-4" aria-hidden />{previous ? 'Save changes' : 'Submit check-in'}</>}</Submit>
      </div>
    </form>
  );
}
