import { beforeAll, describe, expect, test } from 'vitest';
import { World, at, habitGoal } from './helpers.mjs';

async function players(w, n, prefix) {
  return Promise.all(Array.from({ length: n }, (_, i) => i)).then(async (l) => { const r = []; for (const i of l) r.push(await w.user(`${prefix}_${i}`)); return r; });
}

describe('fixtures', () => {
  let w;
  beforeAll(async () => { w = await World.create(); });
  test.each([2, 3, 4, 5, 6, 7, 10])('%i players get a fair round robin', async (n) => {
    w.now = new Date('2027-02-20T12:00:00Z');
    const ids = await players(w, n, `f${n}`);
    const league = await w.league(ids[0], ids.slice(1));
    const season = await w.season(ids[0], league, { weeks: 12, players: ids });
    const rows = await w.raw('select g.number, f.home_id, f.away_id from public.fixtures f join public.gameweeks g on g.id = f.gameweek_id where f.season_id = $1', [season]);
    const met = {}, byes = Object.fromEntries(ids.map((i) => [i, 0])), home = Object.fromEntries(ids.map((i) => [i, 0]));
    for (let gw = 1; gw <= 12; gw++) {
      const week = rows.filter((r) => r.number === gw);
      const seen = week.flatMap((r) => [r.home_id, r.away_id]).filter(Boolean);
      expect(seen.length).toBe(n);
      expect(new Set(seen).size).toBe(n);
      expect(week.filter((r) => !r.away_id).length).toBe(n % 2);
      for (const r of week) {
        if (!r.away_id) { byes[r.home_id]++; continue; }
        home[r.home_id]++;
        const key = [r.home_id, r.away_id].sort().join();
        met[key] = (met[key] ?? 0) + 1;
      }
    }
    const spread = (v) => Math.max(...v) - Math.min(...v);
    expect(Object.keys(met).length).toBe((n * (n - 1)) / 2 <= 12 * Math.floor(n / 2) ? (n * (n - 1)) / 2 : Object.keys(met).length);
    expect(spread(Object.values(met))).toBeLessThanOrEqual(1);
    expect(spread(Object.values(byes))).toBeLessThanOrEqual(1);
  });
});

describe('a whole season with four real users', () => {
  let w, a, b, c, d, league, season;
  const full = { workouts_done: 4, nutrition: 'full', habit_count: 10 };       // 20
  const mid = { workouts_done: 2, nutrition: 'partial', habit_count: 5 };      // 11
  const low = { workouts_done: 1, nutrition: 'none', habit_count: 0 };         // 3
  const approveAll = async (n) => w.call(a, 'approve_all', (await w.gameweek(season, n)).id);
  const table = () => w.as(b, 'select * from public.get_standings($1)', [season]);

  beforeAll(async () => {
    w = await World.create();
    [a, b, c, d] = await players(w, 4, 'p');
    league = await w.league(a, [b, c, d]);
    season = await w.season(a, league, { weeks: 6, players: [a, b, c, d] });
  });

  test('scores stay hidden from rivals until the gameweek is confirmed', async () => {
    w.now = at(1);
    await w.checkin(a, season, 1, full); await w.checkin(b, season, 1, mid); await w.checkin(c, season, 1, low);
    await w.call(a, 'approve_all', (await w.gameweek(season, 1)).id);
    expect((await w.as(c, 'select user_id from public.scores where season_id = $1', [season])).map((r) => r.user_id)).toEqual([c]);
    expect((await table()).every((r) => Number(r.fitness_points) === 0)).toBe(true);
  });
  test('the gameweek confirms itself after the deadline and fills in the missing player', async () => {
    w.now = at(2, 0, 1);
    await w.call(b, 'sync_league', league.id);
    expect((await w.gameweek(season, 1)).status).toBe('confirmed');
    expect((await w.gameweek(season, 2)).status).toBe('open');
    const rows = await table();
    expect(Object.fromEntries(rows.map((r) => [r.user_id, Number(r.fitness_points)]))).toEqual({ [a]: 20, [b]: 11, [c]: 3, [d]: 0 });
    expect(rows.find((r) => r.user_id === d).completed).toBe(0);
  });
  test('fixture results follow confirmed points: 3 for a win, 1 for a draw', async () => {
    const results = await w.raw(`select f.home_id, f.away_id, r.* from public.fixture_results r join public.fixtures f on f.id = r.fixture_id where r.season_id = $1`, [season]);
    expect(results.length).toBe(2);
    for (const r of results) {
      const h = Number(r.home_points), x = Number(r.away_points);
      expect(r.outcome).toBe(h > x ? 'home' : h < x ? 'away' : 'draw');
    }
    expect((await table()).reduce((n, r) => n + r.league_points, 0)).toBe(6);
  });
  test('a repeat sync changes nothing', async () => {
    const before = JSON.stringify(await table());
    for (let i = 0; i < 3; i++) await w.call(c, 'sync_league', league.id);
    expect(JSON.stringify(await table())).toBe(before);
    expect((await w.raw(`select count(*)::int n from public.activity_events where kind = 'results_confirmed' and season_id = $1`, [season]))[0].n).toBe(1);
  });
  test('without approval the results wait', async () => {
    w.now = at(2);
    for (const p of [a, b, c, d]) await w.checkin(p, season, 2, mid);
    w.now = at(3, 0, 1);
    await w.call(a, 'sync_league', league.id);
    expect((await w.gameweek(season, 2)).status).toBe('closed');
    await expect(w.checkin(b, season, 2, full)).rejects.toThrow(/deadline/);
    await approveAll(2);
    expect((await w.gameweek(season, 2)).status).toBe('confirmed');
    const draws = await w.raw(`select r.outcome from public.fixture_results r join public.gameweeks g on g.id = r.gameweek_id where g.season_id = $1 and g.number = 2`, [season]);
    expect(draws.map((r) => r.outcome)).toEqual(['draw', 'draw']);
  });
  test('reopening lets one player edit, and the player cannot do it alone', async () => {
    w.now = at(3);
    const id = await w.checkin(b, season, 3, low);
    for (const p of [a, c, d]) await w.checkin(p, season, 3, mid);
    await expect(w.call(b, 'reopen_checkin', id, 24, 'x')).rejects.toThrow(/administrator/);
    w.now = at(4, 0, 1);
    await w.call(b, 'request_reopen', id, 'Forgot a run');
    await w.call(a, 'reopen_checkin', id, 24, 'ok');
    await approveAll(3);
    expect((await w.gameweek(season, 3)).status).not.toBe('confirmed');
    await w.checkin(b, season, 3, full);
    expect((await w.raw('select is_late from public.checkins where id = $1', [id]))[0].is_late).toBe(false);
    await approveAll(3);
    expect((await w.gameweek(season, 3)).status).toBe('confirmed');
  });
  test('a correction after confirmation updates score, fixture and audit trail', async () => {
    const [row] = await w.raw(`select c.id from public.checkins c join public.gameweeks g on g.id = c.gameweek_id where c.user_id = $1 and g.season_id = $2 and g.number = 3`, [b, season]);
    await expect(w.call(b, 'correct_checkin', row.id, 4, 'full', 'full', true, 'me please')).rejects.toThrow(/administrator/);
    await w.call(a, 'correct_checkin', row.id, 0, 'none', 'none', true, 'Evidence did not match');
    const [score] = await w.raw('select total from public.scores where checkin_id = $1', [row.id]);
    expect(Number(score.total)).toBe(2);
    const [fx] = await w.raw(`select f.home_id, r.* from public.fixture_results r join public.fixtures f on f.id = r.fixture_id join public.gameweeks g on g.id = f.gameweek_id
      where g.season_id = $1 and g.number = 3 and $2 in (f.home_id, f.away_id)`, [season, b]);
    expect(fx.outcome).toBe(fx.home_id === b ? 'away' : 'home');
    expect((await w.raw(`select count(*)::int n from public.audit_logs where action = 'checkin_corrected'`))[0].n).toBe(1);
  });
  test('changing the scoring leaves played and open gameweeks alone', async () => {
    const before = JSON.stringify(await table());
    await w.call(a, 'set_scoring', league.id, 20, 10, 10, 5, 5);
    expect(JSON.stringify(await table())).toBe(before);
    const totals = await w.raw(`select g.number, s.total::float from public.gameweeks g join public.scoring_configs s on s.id = g.scoring_config_id where season_id = $1 order by 1`, [season]);
    expect(totals.map((t) => t.total)).toEqual([20, 20, 20, 20, 40, 40]);
  });
  test('cup: seeded bracket, ties settled, winner crowned with the season', async () => {
    w.now = at(4);
    await expect(w.call(a, 'create_cup', season, 'Cup', null, 6)).rejects.toThrow(/gameweek 5 or earlier/);
    await expect(w.call(b, 'create_cup', season, 'Cup', null, 5)).rejects.toThrow(/administrator/);
    await w.call(a, 'create_cup', season, 'Cup', null, 5);
    for (const p of [a, b, c, d]) await w.checkin(p, season, 4, mid);
    w.now = at(5); await approveAll(4);
    await w.call(a, 'sync_league', league.id);
    await w.checkin(a, season, 5, full); await w.checkin(b, season, 5, mid); await w.checkin(c, season, 5, mid); await w.checkin(d, season, 5, low);
    w.now = at(6); await approveAll(5); await w.call(a, 'sync_league', league.id);
    const ties = await w.raw('select t.* from public.cup_ties t join public.cups c on c.id = t.cup_id where c.season_id = $1 order by round, slot', [season]);
    expect(ties.length).toBe(3);
    expect(ties.slice(0, 2).every((t) => t.winner_id)).toBe(true);
    expect([ties[2].home_id, ties[2].away_id]).toEqual([ties[0].winner_id, ties[1].winner_id]);
    expect([ties[2].home_id, ties[2].away_id]).toContain(a);
    for (const p of [b, c, d]) await w.checkin(p, season, 6, mid);
    await w.checkin(a, season, 6, full);
    w.now = at(7); await approveAll(6);
    const [s] = await w.raw('select status from public.seasons where id = $1', [season]);
    expect(s.status).toBe('completed');
    expect((await w.raw('select winner_id, status from public.cups where season_id = $1', [season]))[0]).toEqual({ winner_id: a, status: 'completed' });
  });
  test('the final table, champions and honours are stored', async () => {
    const final = await w.as(d, 'select * from public.season_standings where season_id = $1 order by overall_position', [season]);
    expect(final.length).toBe(4);
    expect(final[0].user_id).toBe(a);
    const honours = await w.as(d, `select kind, user_id from public.awards where season_id = $1 and scope = 'season'`, [season]);
    expect(honours).toContainEqual({ kind: 'season_champion', user_id: a });
    expect(honours).toContainEqual({ kind: 'cup_winner', user_id: a });
    expect(honours.some((h) => h.kind === 'h2h_champion')).toBe(true);
    const badges = (await w.as(a, 'select code from public.player_achievements where user_id = $1', [a])).map((r) => r.code);
    expect(badges).toEqual(expect.arrayContaining(['first_checkin', 'perfect_gameweek', 'five_checkins', 'season_champion', 'cup_winner']));
    expect((await w.as(a, `select distinct month from public.awards where season_id = $1 and scope = 'month' order by 1`, [season])).map((r) => r.month)).toEqual([1, 2]);
  });
  test('finished results are final and survive a new season', async () => {
    const [row] = await w.raw(`select id from public.checkins where season_id = $1 limit 1`, [season]);
    await expect(w.call(a, 'correct_checkin', row.id, 0, 'none', 'none', true, 'late change')).rejects.toThrow(/final/);
    const before = JSON.stringify(await table());
    const next = await w.call(a, 'save_season', league.id, null, 'Next', 4, '2027-06-07', '00:00', 6, '21:00', 0, 4);
    for (const p of [a, b]) await w.call(p, 'save_goal', next, habitGoal({ category: 'bulking' }));
    await w.call(a, 'start_season', next);
    expect(JSON.stringify(await table())).toBe(before);
  });
});

describe('automatic approval and withdrawals', () => {
  test('with auto-approve a gameweek settles without an administrator', async () => {
    const w = await World.create();
    const [a, b, c] = await players(w, 3, 'z');
    const league = await w.league(a, [b, c], { auto: true });
    const season = await w.season(a, league, { weeks: 2, players: [a, b, c] });
    w.now = at(1);
    await w.checkin(a, season, 1); await w.checkin(b, season, 1);
    await w.call(c, 'leave_league', league.id);
    w.now = at(2);
    await w.raw(`select set_config('ffl.now', $1, false)`, [w.now.toISOString()]);
    await w.raw('select private.process_due()'); // what the scheduled job runs
    await w.raw(`select set_config('ffl.now', '', false)`);
    expect((await w.gameweek(season, 1)).status).toBe('confirmed');
    const rows = await w.as(a, 'select * from public.get_standings($1)', [season]);
    expect(rows.find((r) => r.user_id === c).player_status).toBe('withdrawn');
    expect(rows.find((r) => r.user_id === a)).toMatchObject({ overall_position: 1 });
    await w.call(a, 'end_season', season);
    expect((await w.raw('select status from public.seasons where id = $1', [season]))[0].status).toBe('completed');
  });
});
