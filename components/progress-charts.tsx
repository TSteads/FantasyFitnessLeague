import type { Progress } from '@/lib/types';
import { TrendChart, WorkoutChart } from './charts';
import { Card, Empty } from './ui';

// The physical side of a player's season. Parts they keep private simply do not arrive from the server.
export function ProgressCharts({ progress, own }: { progress: Progress; own: boolean }) {
  const { weeks, can, goal, weight_goal: w, strength } = progress;
  const weights = weeks.filter((x) => x.weight != null).map((x) => ({ x: String(x.gameweek), y: Number(x.weight) }));
  const metric = weeks.filter((x) => x.metric != null).map((x) => ({ x: String(x.gameweek), y: Number(x.metric) }));
  const workouts = weeks.filter((x) => x.workouts_done != null).map((x) => ({ gw: x.gameweek, done: x.workouts_done!, planned: x.workouts_planned! }));
  const lifts = Object.entries(Object.groupBy(strength ?? [], (s) => s.exercise.trim().toLowerCase()));
  const waist = weeks.filter((x) => x.measurements?.waist).map((x) => ({ x: String(x.gameweek), y: Number(x.measurements!.waist) }));
  const cards = [
    weights.length > 0 && <Card key="w" title="Weight"><TrendChart data={weights} unit=" kg" label="Weight" target={w?.target} range={w?.min != null && w.max != null ? [Number(w.min), Number(w.max)] : null} /></Card>,
    metric.length > 0 && <Card key="m" title={goal?.metric_name ?? 'Goal measurement'}><TrendChart data={metric} unit={goal?.metric_unit ? ` ${goal.metric_unit}` : ''} label={goal?.metric_name ?? 'Value'} /></Card>,
    workouts.length > 0 && <Card key="o" title="Workouts"><WorkoutChart data={workouts} /></Card>,
    ...lifts.map(([key, list]) => {
      const byWeek = Object.values(Object.groupBy(list!, (s) => String(s.gameweek))).map((s) => s!.reduce((a, b) => (Number(b.weight_kg) > Number(a.weight_kg) ? b : a)));
      const target = goal?.strength_targets.find((t) => t.exercise.trim().toLowerCase() === key);
      return <Card key={key} title={list![0].exercise}><TrendChart data={byWeek.map((s) => ({ x: String(s.gameweek), y: Number(s.weight_kg) }))} unit=" kg" label="Heaviest set" target={target?.target_kg} /></Card>;
    }),
    waist.length > 1 && <Card key="waist" title="Waist"><TrendChart data={waist} unit=" cm" label="Waist" /></Card>,
  ].filter(Boolean);
  if (!cards.length) return <Card><Empty title={own ? 'Nothing to chart yet' : 'Kept private'}>{own ? 'Weight, workouts and lifts from your check-ins build up here.' : can.stats || can.weight ? 'This player has not logged any progress this season.' : 'This player shares results, not training details.'}</Empty></Card>;
  return <div className="grid gap-5 lg:grid-cols-2">{cards}</div>;
}
