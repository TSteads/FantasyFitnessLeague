import { beforeAll, describe, expect, test } from 'vitest';
import { World, at, cutGoal, habitGoal } from './helpers.mjs';

let w, a, b, c, league, season;
const points = async (id) => (await w.raw('select provisional, goal_result, flags, is_late from public.checkins where id = $1', [id]))[0];

beforeAll(async () => {
  w = await World.create();
  [a, b, c] = [await w.user('ann'), await w.user('ben'), await w.user('cat')];
  league = await w.league(a, [b, c]);
  season = await w.season(a, league, {
    weeks: 10, late: 12, players: [a, b, c],
    goals: {
      [a]: cutGoal(100, 95), [b]: cutGoal(70, 66.5),
      [c]: habitGoal({ goal_type: 'weight_range', range_min: 69, range_max: 71, start_weight: 70 }),
    },
  });
});

describe('weekly points', () => {
  test('a full week is worth 20 points', async () => {
    w.now = at(1);
    expect((await points(await w.checkin(a, season, 1, { weight_kg: 99.5 }))).provisional).toMatchObject({ goal: 10, workouts: 4, nutrition: 4, checkin: 2, total: 20, max: 20 });
  });
  test('workouts score by share of the plan, and extra sessions earn nothing', async () => {
    for (const [done, expected] of [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [9, 4]]) {
      expect((await points(await w.checkin(a, season, 1, { weight_kg: 99.5, workouts_done: done }))).provisional.workouts).toBe(expected);
    }
  });
  test('nutrition is full, half or nothing', async () => {
    for (const [answer, expected] of [['full', 4], ['partial', 2], ['none', 0]]) {
      expect((await points(await w.checkin(a, season, 1, { weight_kg: 99.5, nutrition: answer }))).provisional.nutrition).toBe(expected);
    }
  });
  test('the same relative progress scores the same at any body weight', async () => {
    w.now = at(6);
    for (const share of [1, 0.6, 0.35, 0.1]) {
      const heavy = await points(await w.checkin(a, season, 6, { weight_kg: 100 - 5 * 0.6 * share }));
      const light = await points(await w.checkin(b, season, 6, { weight_kg: 70 - 3.5 * 0.6 * share }));
      expect(heavy.goal_result).toBe(light.goal_result);
    }
    expect((await points(await w.checkin(a, season, 6, { weight_kg: 97 }))).goal_result).toBe('full');
    expect((await points(await w.checkin(a, season, 6, { weight_kg: 98.3 }))).goal_result).toBe('partial');
    expect((await points(await w.checkin(a, season, 6, { weight_kg: 99.9 }))).goal_result).toBe('none');
  });
  test('half a percent of fluctuation costs nothing', async () => {
    expect((await points(await w.checkin(a, season, 6, { weight_kg: 97.5 }))).goal_result).toBe('full');
  });
  test('rapid loss is capped and flagged, never rewarded', async () => {
    w.now = at(7);
    await w.checkin(a, season, 6, { weight_kg: 97.5 }).catch(() => {}); // already stored
    const r = await points(await w.checkin(a, season, 7, { weight_kg: 95 }));
    expect(r.flags).toContain('rapid_change');
    expect(r.goal_result).toBe('partial');
  });
  test('going well past the goal is not a full result', async () => {
    const r = await points(await w.checkin(a, season, 7, { weight_kg: 92.5 }));
    expect(r.flags).toContain('beyond_goal');
    expect(r.goal_result).not.toBe('full');
  });
  test('maintenance: in range, just outside, far outside', async () => {
    for (const [kg, expected] of [[70, 'full'], [69, 'full'], [71, 'full'], [71.5, 'partial'], [68.5, 'partial'], [72.5, 'none'], [70, 'full']]) {
      expect((await points(await w.checkin(c, season, 7, { weight_kg: kg }))).goal_result).toBe(expected);
    }
  });
  test('no weigh-in means no goal points but everything else still counts', async () => {
    const r = await points(await w.checkin(a, season, 7, {}));
    expect(r.provisional).toMatchObject({ goal: 0, total: 10 });
    expect(r.flags).toContain('no_measurement');
  });
  test('a late first submission loses only the check-in points', async () => {
    w.now = at(8, 6, 23);
    const r = await points(await w.checkin(c, season, 8, { weight_kg: 70 }));
    expect(r.is_late).toBe(true);
    expect(r.provisional).toMatchObject({ checkin: 0, total: 18 });
    w.now = at(9, 0, 10);
    await expect(w.checkin(a, season, 8, {})).rejects.toThrow(/deadline/i);
  });
  test('resubmitting replaces the entry and keeps every version', async () => {
    w.now = at(9);
    const first = await w.checkin(c, season, 9, { weight_kg: 70, workouts_done: 1 });
    const second = await w.checkin(c, season, 9, { weight_kg: 70, workouts_done: 4 });
    expect(second).toBe(first);
    expect((await w.raw('select count(*)::int n from public.checkins where user_id = $1 and gameweek_id = (select gameweek_id from public.checkins where id = $2)', [c, first]))[0].n).toBe(1);
    const revisions = await w.as(c, 'select version, kind, snapshot from public.checkin_revisions where checkin_id = $1 order by version', [first]);
    expect(revisions.map((r) => [r.kind, r.snapshot.workouts_done])).toEqual([['submitted', 1], ['edited', 4]]);
  });
});

describe('bad input', () => {
  test.each([
    [{ workouts_done: -1 }, /between 0 and 21/], [{ workouts_done: 'x' }, /must be a number/], [{ workouts_done: 'NaN' }, /between/], [{ workouts_done: null }, /how many workouts/],
    [{ nutrition: 'great' }, /nutrition/], [{ weight_kg: 5 }, /Weight must be between/], [{ strength: [{ exercise: '', weight_kg: 5, reps: 1 }] }, /name/],
  ])('%j is refused', async (values, message) => {
    w.now = at(9);
    await expect(w.checkin(c, season, 9, values)).rejects.toThrow(message);
  });
  test('a gameweek cannot be checked into early', async () => {
    await expect(w.checkin(c, season, 10)).rejects.toThrow(/not opened/);
  });
});

describe('goal rules', () => {
  let s2, l2, p, q;
  beforeAll(async () => {
    w.now = new Date('2027-02-20T12:00:00Z');
    [p, q] = [await w.user('pam'), await w.user('quin')];
    l2 = await w.league(p, [q]);
    s2 = await w.season(p, l2, { weeks: 10, review: 4, players: [p, q], start: false });
  });
  test.each([
    [cutGoal(100, 85), /too fast/], [cutGoal(100, 105), /below your starting/], [cutGoal(100, 99.5), /at least 1%/],
    [cutGoal(70, 75, { category: 'bulking' }), /too fast/], [cutGoal(70, 69, { category: 'maintenance' }), /weight range/],
    [cutGoal(100, 95, { nutrition_objective: 'Eat 800 kcal a day' }), /very low calorie/],
    [habitGoal({ goal_type: 'weight_range', range_min: 60, range_max: 70 }), /within 5%/],
    [habitGoal({ habit_partial: 10 }), /lower than/], [habitGoal({ goal_type: 'metric', metric_name: 'Body Weight', metric_start: 80, metric_target: 60 }), /Use a weight goal/],
  ])('%j is refused', async (goal, message) => {
    await expect(w.call(p, 'save_goal', s2, goal)).rejects.toThrow(message);
  });
  test('strength goals follow the planned path', async () => {
    await w.call(p, 'save_goal', s2, habitGoal({ category: 'bulking', goal_type: 'metric', metric_name: 'Squat', metric_unit: 'kg', metric_start: 100, metric_target: 120 }));
    await w.call(p, 'start_season', s2);
    w.now = at(5);
    expect((await points(await w.checkin(p, s2, 5, { metric_value: 110 }))).goal_result).toBe('full');
    expect((await points(await w.checkin(p, s2, 5, { metric_value: 105 }))).goal_result).toBe('partial');
    expect((await points(await w.checkin(p, s2, 5, { metric_value: 100 }))).goal_result).toBe('none');
  });
  test('changes are free in the review period, then need approval, and never touch the past', async () => {
    w.now = at(2);
    const s3l = await w.league(p, [q]);
    w.now = new Date('2027-02-20T12:00:00Z');
    const s3 = await w.season(p, s3l, { weeks: 10, review: 4, players: [p, q] });
    w.now = at(1);
    const early = await w.checkin(q, s3, 1, { habit_count: 5 });
    await expect(w.call(q, 'save_goal', s3, habitGoal({ habit_full: 5, habit_partial: 2 }))).rejects.toThrow(/why/);
    expect(await w.call(q, 'save_goal', s3, habitGoal({ habit_full: 5, habit_partial: 2, change_reason: 'Sore knee' }))).toBe('active');
    const again = await w.checkin(q, s3, 1, { habit_count: 5 });
    expect(again).toBe(early);
    expect((await points(again)).goal_result).toBe('partial'); // still judged by the original goal
    w.now = at(2);
    expect((await points(await w.checkin(q, s3, 2, { habit_count: 5 }))).goal_result).toBe('full');
    w.now = at(6);
    expect(await w.call(q, 'save_goal', s3, habitGoal({ habit_full: 2, habit_partial: 1, change_reason: 'Holiday' }))).toBe('pending');
    const [req] = await w.as(p, `select id from public.goals where season_id = $1 and status = 'pending'`, [s3]);
    await expect(w.call(q, 'decide_goal', req.id, true)).rejects.toThrow(/administrator/);
    await w.call(p, 'decide_goal', req.id, true);
    expect((await points(await w.checkin(q, s3, 6, { habit_count: 3 }))).goal_result).toBe('partial');
    w.now = at(7);
    expect((await points(await w.checkin(q, s3, 7, { habit_count: 3 }))).goal_result).toBe('full');
    const log = await w.as(p, `select action from public.audit_logs where league_id = $1 and subject_id = $2 and action like 'goal%' order by id`, [s3l.id, q]);
    expect(log.map((l) => l.action)).toEqual(['goal_set', 'goal_changed', 'goal_change_requested', 'goal_change_approved']);
  });
});
