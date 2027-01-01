import { beforeAll, expect, test } from 'vitest';
import { World } from './helpers.mjs';

let w, me, other, league;
beforeAll(async () => {
  w = await World.create(); w.now = undefined;
  [me, other] = [await w.user('viewer'), await w.user('somebody')];
  league = await w.call(me, 'load_demo');
});

test('six players, two of each category, and a consistent history', async () => {
  const seasons = await w.as(me, 'select id, number, status from public.seasons where league_id = $1 order by number', [league]);
  expect(seasons.map((s) => s.status)).toEqual(['completed', 'active']);
  for (const s of seasons) {
    const rows = await w.as(me, 'select * from public.get_standings($1)', [s.id]);
    expect(rows.length).toBe(6);
    const by = rows.reduce((m, r) => ({ ...m, [r.category]: (m[r.category] ?? 0) + 1 }), {});
    expect(by).toEqual({ cutting: 2, bulking: 2, maintenance: 2 });
    const sum = (k) => rows.reduce((n, r) => n + Number(r[k]), 0);
    expect(sum('won')).toBe(sum('lost'));
    expect(sum('points_for')).toBeCloseTo(sum('fitness_points'));
    expect(sum('league_points')).toBe(sum('won') * 3 + sum('drawn'));
  }
  const [cup] = await w.as(me, `select status, winner_id from public.cups where season_id = $1`, [seasons[0].id]);
  expect(cup.status).toBe('completed'); expect(cup.winner_id).not.toBeNull();
  const [late] = await w.raw(`select count(*)::int n from public.activity_events where created_at > now()`);
  expect(late.n).toBe(0);
  const totals = await w.raw('select total from public.scores s join public.seasons se on se.id = s.season_id where league_id = $1', [league]);
  expect(totals.every((t) => Number(t.total) >= 0 && Number(t.total) <= 20)).toBe(true);
});
test('the sandbox is private and sealed off from real play', async () => {
  expect((await w.as(other, 'select * from public.leagues')).length).toBe(0);
  expect((await w.as(other, 'select * from public.profiles where is_demo')).length).toBe(0);
  await expect(w.call(me, 'create_invitation', league, null, null)).rejects.toThrow(/Demo leagues/);
  const [s] = await w.as(me, `select id from public.seasons where status = 'active'`);
  await expect(w.call(me, 'save_goal', s.id, {})).rejects.toThrow(/demo/);
});
test('the owner can review demo check-ins, reset and remove the league', async () => {
  const [c] = await w.as(me, `select id from public.checkins where status = 'submitted' limit 1`);
  await w.call(me, 'approve_checkin', c.id);
  const next = await w.call(me, 'load_demo');
  expect(next).not.toBe(league);
  expect((await w.as(me, 'select id from public.leagues')).length).toBe(1);
  await w.call(me, 'remove_demo');
  expect((await w.as(me, 'select id from public.leagues')).length).toBe(0);
});
