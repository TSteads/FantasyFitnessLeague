'use client';

import { useState } from 'react';
import { saveSeason } from '@/lib/actions/season';
import { WEEKDAYS } from '@/lib/format';
import type { Season } from '@/lib/types';
import { ActionForm, Field, Submit } from './forms';

export function SeasonForm({ league, season, defaults }: { league: string; season: Season | null; defaults: { name: string; start: string } }) {
  const [start, setStart] = useState(season?.start_date ?? defaults.start);
  const [weeks, setWeeks] = useState(String(season?.weeks ?? 12));
  const fixed = season?.status === 'active';
  const first = new Date(`${start}T00:00:00Z`);
  const valid = !Number.isNaN(first.getTime());
  const day = (n: number) => WEEKDAYS[((valid ? first.getUTCDay() : 1) + n) % 7];
  const end = valid && Number(weeks) ? new Date(first.getTime() + Number(weeks) * 7 * 86_400_000 - 86_400_000) : null;
  return (
    <ActionForm action={saveSeason} hidden={{ league, season: season?.id ?? '', ...(fixed ? { weeks: String(season.weeks), start_date: season.start_date, start_time: season.start_time } : {}) }} className="grid gap-5">
      <Field label="Season name"><input className="field" name="name" required maxLength={50} defaultValue={season?.name ?? defaults.name} /></Field>
      {!fixed && <>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="First day"><input className="field" type="date" name="start_date" required value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Start time"><input className="field" type="time" name="start_time" required defaultValue={(season?.start_time ?? '00:00').slice(0, 5)} /></Field>
          <Field label="Gameweeks"><input className="field" type="number" name="weeks" required min={2} max={52} value={weeks} onChange={(e) => setWeeks(e.target.value)} /></Field>
        </div>
        {end && <p className="-mt-2 text-mute">Gameweeks start on {day(0)}s. The season ends on {end.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.</p>}
      </>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Check-in deadline"><select className="field" name="deadline_day" defaultValue={season?.deadline_day ?? 6}>{[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{day(n)}{n === 0 ? ' (day one)' : ''}</option>)}</select></Field>
        <Field label="Deadline time"><input className="field" type="time" name="deadline_time" required defaultValue={(season?.deadline_time ?? '21:00').slice(0, 5)} /></Field>
        <Field label="Late check-ins"><select className="field" name="late_hours" defaultValue={season?.late_hours ?? 0}><option value="0">Not accepted</option>{[6, 12, 24, 48].map((h) => <option key={h} value={h}>Up to {h} hours</option>)}</select></Field>
      </div>
      <Field label="Goal review period" hint="Players can adjust their goal freely for this many gameweeks. After that you approve changes."><select className="field sm:max-w-52" name="review_weeks" defaultValue={season?.review_weeks ?? 4}>{[0, 1, 2, 3, 4, 6, 8].map((n) => <option key={n} value={n}>{n === 0 ? 'None' : `${n} gameweek${n === 1 ? '' : 's'}`}</option>)}</select></Field>
      <div><Submit className={season ? 'btn-plain' : 'btn-primary'}>{season ? 'Save changes' : 'Create season'}</Submit></div>
      {fixed && <p className="-mt-2 text-sm text-mute">Changes apply to gameweeks that have not opened yet.</p>}
    </ActionForm>
  );
}
