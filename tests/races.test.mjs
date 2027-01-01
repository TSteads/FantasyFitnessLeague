// Many people acting at the same instant, on a real PostgreSQL server with a separate connection each.
// The other tests use an in-process database that handles one request at a time, so it cannot show these problems.
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { applyMigrations } from '../dev/database.mjs';
import { startPostgres } from '../dev/postgres.mjs';
import { BEFORE, START, at, habitGoal } from './helpers.mjs';

let server, pool;
beforeAll(async () => {
  server = await startPostgres();
  pool = new pg.Pool({ ...server.config, max: 40 });
  const c = await pool.connect();
  await applyMigrations((sql) => c.query(sql)); c.release();
}, 120_000);
afterAll(async () => { await pool?.end(); await server?.stop(); }, 60_000);

const raw = async (sql, args) => (await pool.query(sql, args)).rows;
async function as(user, now, sql, args = []) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claims', $1, true), set_config('ffl.now', $2, true)`, [JSON.stringify({ sub: user, role: 'authenticated' }), now.toISOString()]);
    await c.query('set local role authenticated');
    const { rows } = await c.query(sql, args);
    await c.query('commit');
    return rows;
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
const call = (user, now, fn, ...args) => as(user, now, `select public.${fn}(${args.map((a, i) => `$${i + 1}${a && typeof a === 'object' ? '::jsonb' : ''}`).join(', ')}) v`, args.map((a) => (a && typeof a === 'object' ? JSON.stringify(a) : a))).then((r) => r[0].v);
const user = async (name) => (await raw('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [`${name}${Math.random()}@example.test`, { username: name, display_name: name }]))[0].id;
const settle = async (jobs) => { const r = await Promise.allSettled(jobs); return { ok: r.filter((x) => x.status === 'fulfilled').map((x) => x.value), failed: r.filter((x) => x.status === 'rejected').map((x) => x.reason) }; };
// Nobody should ever be the victim of a deadlock: that reads as "something went wrong".
const noDeadlocks = (failed) => expect(failed.filter((e) => e.code === '40P01' || e.code === '23505').map((e) => e.message)).toEqual([]);

async function playing(names, admins = 1, weeks = 3) {
  const ids = []; for (const n of names) ids.push(await user(n));
  const league = await call(ids[0], BEFORE, 'create_league', 'Racers', '', 'UTC', false, false);
  const [{ code }] = await raw('select code from public.invitations where league_id = $1', [league]);
  for (const id of ids.slice(1)) await call(id, BEFORE, 'join_league', code);
  for (const id of ids.slice(1, admins)) await call(ids[0], BEFORE, 'set_member_role', (await raw('select id from public.league_members where user_id = $1 and league_id = $2', [id, league]))[0].id, 'admin');
  const season = await call(ids[0], BEFORE, 'save_season', league, null, 'S', weeks, START, '00:00', 6, '21:00', 0, 4);
  for (const id of ids) await call(id, BEFORE, 'save_goal', season, habitGoal());
  await call(ids[0], BEFORE, 'start_season', season);
  const gws = await raw('select id from public.gameweeks where season_id = $1 order by number', [season]);
  return { ids, league, code, season, gws: gws.map((g) => g.id) };
}
const answer = (walks = 10) => ({ workouts_done: 4, nutrition: 'full', habit_count: walks });

test('30 people register one username at once: exactly one gets it', async () => {
  const { ok, failed } = await settle(Array.from({ length: 30 }, (_, i) => user(i % 2 ? 'Wanted' : 'wANTED')));
  expect(ok).toHaveLength(1);
  for (const e of failed) expect(e.message).toMatch(/username is taken/);
  expect((await raw(`select count(*)::int n from public.profiles where lower(username) = 'wanted'`))[0].n).toBe(1);
  expect((await raw(`select count(*)::int n from auth.users where raw_user_meta_data ->> 'username' ilike 'wanted'`))[0].n).toBe(1);
});
test('people renaming to one name, swapping names and signing up with it at once never share it', async () => {
  const ids = await Promise.all(Array.from({ length: 10 }, (_, i) => user(`swap_${i}`)));
  const { ok, failed } = await settle([...ids.map((id) => call(id, BEFORE, 'update_profile', 'Prize', 'P', '')), ...Array.from({ length: 10 }, () => user('prize'))]);
  expect(ok).toHaveLength(1); noDeadlocks(failed);
  await settle([call(ids[0], BEFORE, 'update_profile', 'swap_1', 'P', ''), call(ids[1], BEFORE, 'update_profile', 'swap_0', 'P', '')]);
  const dup = await raw('select lower(username) from public.profiles group by 1 having count(*) > 1');
  expect(dup).toEqual([]);
});
test('a five-use invitation lets in exactly five of twenty', async () => {
  const owner = await user('inviter');
  const league = await call(owner, BEFORE, 'create_league', 'Small', '', 'UTC', false, false);
  const code = await call(owner, BEFORE, 'create_invitation', league, 5, null);
  const ids = await Promise.all(Array.from({ length: 20 }, (_, i) => user(`guest_${i}`)));
  const { ok, failed } = await settle(ids.map((id) => call(id, BEFORE, 'join_league', code)));
  expect(failed).toEqual([]);
  expect(ok.filter((r) => r.status === 'active')).toHaveLength(5);
  expect((await raw(`select count(*)::int n from public.league_members where league_id = $1 and status = 'active'`, [league]))[0].n).toBe(6);
});
test('the same person joining five times at once becomes one member and uses one place', async () => {
  const owner = await user('inviter2'), guest = await user('keen');
  const league = await call(owner, BEFORE, 'create_league', 'Keen', '', 'UTC', false, false);
  const code = await call(owner, BEFORE, 'create_invitation', league, 5, null);
  const { failed } = await settle(Array.from({ length: 5 }, () => call(guest, BEFORE, 'join_league', code)));
  expect(failed).toEqual([]);
  expect((await raw('select uses from public.invitations where code = $1', [code]))[0].uses).toBe(1);
});
test('twelve players check in three times each at once: one result each', async () => {
  const g = await playing(Array.from({ length: 12 }, (_, i) => `runner_${i}`));
  const { failed } = await settle(g.ids.flatMap((id) => [1, 2, 3].map(() => call(id, at(1), 'submit_checkin', g.gws[0], answer()))));
  expect(failed).toEqual([]);
  expect((await raw('select count(*)::int n from public.checkins where season_id = $1', [g.season]))[0].n).toBe(12);
});
test('administrators approving everything while players edit: no collisions, and every score matches its check-in', async () => {
  const g = await playing(Array.from({ length: 10 }, (_, i) => `mixed_${i}`), 3);
  await settle(g.ids.map((id) => call(id, at(1), 'submit_checkin', g.gws[0], answer())));
  const checkins = await raw('select id, user_id from public.checkins where season_id = $1', [g.season]);
  const { failed } = await settle([
    ...[0, 1, 2].map((i) => call(g.ids[i], at(1), 'approve_all', g.gws[0])),
    ...checkins.map((c) => call(g.ids[0], at(1), 'approve_checkin', c.id)), ...checkins.map((c) => call(g.ids[1], at(1), 'approve_checkin', c.id)),
    ...g.ids.map((id) => call(id, at(1), 'submit_checkin', g.gws[0], answer(3))),
  ]);
  noDeadlocks(failed);
  const wrong = await raw(`select c.id from public.checkins c left join public.scores s on s.checkin_id = c.id where c.season_id = $1
    and ((c.status = 'approved' and (s.total is null or s.total <> (c.provisional ->> 'total')::numeric)) or (c.status = 'submitted' and s.checkin_id is not null))`, [g.season]);
  expect(wrong).toEqual([]);
});
test('twenty page views at the moment a gameweek ends settle it once', async () => {
  const g = await playing(Array.from({ length: 6 }, (_, i) => `closer_${i}`), 2, 2);
  for (const id of g.ids) await call(id, at(1), 'submit_checkin', g.gws[0], answer());
  await call(g.ids[0], at(1), 'approve_all', g.gws[0]); await call(g.ids[1], at(1), 'approve_all', g.gws[0]);
  const { failed } = await settle(Array.from({ length: 20 }, (_, i) => call(g.ids[i % 6], at(2), 'sync_league', g.league)));
  expect(failed).toEqual([]);
  const n = async (sql) => (await raw(sql, [g.season]))[0].n;
  expect(await n(`select count(*)::int n from public.activity_events where season_id = $1 and kind = 'results_confirmed'`)).toBe(1);
  expect(await n(`select count(*)::int n from public.activity_events where season_id = $1 and kind = 'gameweek_open'`)).toBe(2);
  expect(await n('select count(*)::int n from public.fixture_results where season_id = $1')).toBe(3);
  const tables = await Promise.all(g.ids.map((id) => as(id, at(2), 'select user_id, fitness_points, league_points, overall_position, h2h_position from public.get_standings($1)', [g.season])));
  for (const t of tables) expect(t).toEqual(tables[0]);
});
test('pressing Create season twice makes one season', async () => {
  const owner = await user('founder');
  const league = await call(owner, BEFORE, 'create_league', 'Twice', '', 'UTC', false, false);
  const { ok } = await settle([1, 2, 3].map(() => call(owner, BEFORE, 'save_season', league, null, 'S', 4, START, '00:00', 6, '21:00', 0, 4)));
  expect(ok).toHaveLength(1);
});
