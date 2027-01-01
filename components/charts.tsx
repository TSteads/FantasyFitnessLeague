'use client';

import { type ReactNode, useSyncExternalStore } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { pts } from '@/lib/format';

const INK = '#f3f5f2', MUTE = '#98a29b', GRID = '#2e3430', SURFACE = '#1c201e', LIME = '#c8f432', SOFT = '#c3cac5';
const axis = { stroke: GRID, tick: { fill: MUTE, fontSize: 12 }, tickLine: false, axisLine: false } as const;
const noop = () => () => {};

type Entry = { name?: ReactNode; value?: unknown; color?: string; dataKey?: unknown };
function Tip({ active, payload, label, unit = '', total }: { active?: boolean; payload?: readonly Entry[]; label?: ReactNode; unit?: string; total?: boolean }) {
  if (!active || !payload?.length) return null;
  const list = payload.filter((p) => p.value != null);
  return (
    <div className="rounded-lg border border-edge bg-raised px-3 py-2 text-sm shadow-lg shadow-black/40">
      <p className="mb-1 font-semibold text-ink">{typeof label === 'number' ? `Gameweek ${label}` : label}</p>
      {list.map((p, i) => <p key={i} className="flex items-center gap-2 text-soft"><span className="size-2 rounded-full" style={{ background: p.color }} /><span className="flex-1 pr-3">{p.name}</span><span className="tabular-nums text-ink">{pts(Number(p.value))}{unit}</span></p>)}
      {total && <p className="mt-1 flex justify-between border-t border-line pt-1 text-ink"><span>Total</span><span className="tabular-nums">{pts(list.reduce((n, p) => n + Number(p.value), 0))}</span></p>}
    </div>
  );
}

// Every chart comes with its numbers as a table, for screen readers and anyone who wants them.
function Frame({ height, children, head, rows, legend }: { height: number; children: ReactNode; head: string[]; rows: (string | number)[][]; legend?: { name: string; color: string }[] }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return (
    <div>
      {legend && <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-soft">{legend.map((l) => <li key={l.name} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: l.color }} />{l.name}</li>)}</ul>}
      <div style={{ height }} aria-hidden>{mounted && <ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer>}</div>
      <details className="mt-3 text-sm"><summary className="w-fit text-mute hover:text-ink">Show as table</summary>
        <div className="mt-2 max-h-64 overflow-auto"><table className="w-full text-left"><thead><tr>{head.map((h) => <th key={h} className="whitespace-nowrap py-1 pr-4 font-medium text-mute">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, n) => <td key={n} className="whitespace-nowrap py-1 pr-4 tabular-nums">{c}</td>)}</tr>)}</tbody></table></div></details>
    </div>
  );
}

export type WeekPoints = { gw: number; goal: number; workouts: number; nutrition: number; checkin: number; average: number };
const STACK = [['goal', 'Personal goal', '#87ab12'], ['workouts', 'Workouts', '#3987e5'], ['nutrition', 'Nutrition', '#d55181'], ['checkin', 'Check-in', '#c98500']] as const;
export function PointsChart({ data, max }: { data: WeekPoints[]; max: number }) {
  const total = (d: WeekPoints) => d.goal + d.workouts + d.nutrition + d.checkin;
  return (
    <Frame height={250} legend={STACK.map(([, name, color]) => ({ name, color }))} head={['Gameweek', ...STACK.map((s) => s[1]), 'Total', 'League average']} rows={data.map((d) => [d.gw, ...STACK.map(([k]) => pts(d[k])), pts(total(d)), pts(d.average)])}>
      <BarChart accessibilityLayer={false} data={data} margin={{ left: -24, right: 4, top: 4 }}>
        <CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey="gw" {...axis} /><YAxis {...axis} domain={[0, max]} tickCount={5} />
        <Tooltip cursor={{ fill: '#ffffff0a' }} content={(p) => <Tip {...p} total />} />
        {STACK.map(([k, name, color], i) => <Bar key={k} dataKey={k} name={name} stackId="a" fill={color} stroke={SURFACE} strokeWidth={2} maxBarSize={28} radius={i === 3 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />)}
      </BarChart>
    </Frame>
  );
}

export function RaceChart({ data, players, me }: { data: Record<string, number>[]; players: { id: string; name: string }[]; me: string }) {
  const order = [...players].sort((a) => (a.id === me ? 1 : -1)); // your line is drawn on top
  const last = data.at(-1) ?? {};
  const leader = [...players].sort((a, b) => (last[b.id] ?? 0) - (last[a.id] ?? 0))[0];
  const colour = (id: string) => (id === me ? LIME : id === leader?.id ? SOFT : '#5d6861');
  const mine = players.find((p) => p.id === me);
  return (
    <Frame height={280} legend={[...(mine ? [{ name: mine.name, color: LIME }] : []), ...(leader && leader.id !== me ? [{ name: `${leader.name}, leading`, color: SOFT }] : []), { name: 'Everyone else', color: '#5d6861' }]}
      head={['Gameweek', ...players.map((p) => p.name)]} rows={data.map((d) => [d.gw, ...players.map((p) => pts(d[p.id]))])}>
      <LineChart accessibilityLayer={false} data={data} margin={{ left: -18, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey="gw" {...axis} /><YAxis {...axis} />
        <Tooltip cursor={{ stroke: MUTE }} content={(p) => <Tip {...p} payload={[...((p.payload ?? []) as unknown as Entry[])].sort((a, b) => Number(b.value) - Number(a.value))} />} />
        {order.map((p) => <Line key={p.id} dataKey={p.id} name={p.name} stroke={colour(p.id)} strokeWidth={p.id === me ? 3 : 2} dot={false} activeDot={{ r: 4, stroke: SURFACE, strokeWidth: 2 }} isAnimationActive={false} strokeLinecap="round" />)}
      </LineChart>
    </Frame>
  );
}

// One measured value over time. The optional target and range are drawn as quiet guides.
export function TrendChart({ data, unit, label, target, range, height = 210 }: { data: { x: string; y: number }[]; unit: string; label: string; target?: number | null; range?: [number, number] | null; height?: number }) {
  const values = [...data.map((d) => d.y), ...(target ? [target] : []), ...(range ?? [])];
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  // Round steps, so the axis reads 78, 80, 82 rather than 77.5, 79.5, 81.5.
  const rough = Math.max((hi - lo) * 1.2, hi * 0.01, 0.4) / 4;
  const unitStep = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * unitStep).find((n) => n >= rough)!;
  const from = Math.max(Math.floor((lo - step * 0.2) / step), 0), to = Math.ceil((hi + step * 0.2) / step);
  const ticks = Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toFixed(4)));
  return (
    <Frame height={height} head={['Gameweek', label]} rows={data.map((d) => [d.x, `${pts(d.y)}${unit}`])}>
      <LineChart accessibilityLayer={false} data={data} margin={{ left: -12, right: 12, top: 12 }}>
        <CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey="x" {...axis} minTickGap={16} /><YAxis {...axis} domain={[ticks[0], ticks.at(-1)!]} ticks={ticks} />
        {range && <ReferenceArea y1={range[0]} y2={range[1]} fill={LIME} fillOpacity={0.08} ifOverflow="extendDomain" />}
        {target != null && <ReferenceLine y={target} stroke={SOFT} strokeWidth={1.5} strokeDasharray="6 4" label={{ value: `Target ${pts(target)}${unit}`, fill: SOFT, fontSize: 12, position: 'insideBottomLeft' }} />}
        <Tooltip cursor={{ stroke: MUTE }} content={(p) => <Tip {...p} unit={unit} />} />
        <Line dataKey="y" name={label} stroke={LIME} strokeWidth={2} dot={{ r: 4, fill: LIME, stroke: SURFACE, strokeWidth: 2 }} activeDot={{ r: 5, stroke: INK, strokeWidth: 2 }} isAnimationActive={false} />
      </LineChart>
    </Frame>
  );
}

export function WorkoutChart({ data }: { data: { gw: number; done: number; planned: number }[] }) {
  return (
    <Frame height={200} head={['Gameweek', 'Done', 'Planned']} rows={data.map((d) => [d.gw, d.done, d.planned])} legend={[{ name: 'Done', color: '#3987e5' }, { name: 'Planned', color: '#454d48' }]}>
      <BarChart accessibilityLayer={false} data={data} margin={{ left: -24, right: 4, top: 4 }} barGap={2}>
        <CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey="gw" {...axis} /><YAxis {...axis} allowDecimals={false} />
        <Tooltip cursor={{ fill: '#ffffff0a' }} content={(p) => <Tip {...p} />} />
        <Bar dataKey="done" name="Done" fill="#3987e5" maxBarSize={16} radius={[4, 4, 0, 0]} isAnimationActive={false} /><Bar dataKey="planned" name="Planned" fill="#454d48" maxBarSize={16} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}
