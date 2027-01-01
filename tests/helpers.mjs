import { createDatabase, asUser } from '../dev/database.mjs';

export const START = '2027-03-01'; // a Monday, UTC league
const DAY = 86_400_000;
// `at(2, 3)` is noon on day 3 (0 = Monday) of gameweek 2.
export const at = (week, day = 2, hour = 12) => new Date(Date.parse(`${START}T00:00:00Z`) + ((week - 1) * 7 + day) * DAY + hour * 3_600_000);
export const BEFORE = new Date('2027-02-20T12:00:00Z');

export class World {
  static async create() {
    const w = new World();
    w.db = await createDatabase();
    w.now = BEFORE;
    return w;
  }
  async user(username) {
    const { rows } = await this.db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [`${username}-${Math.random()}@example.test`, { username, display_name: username }]);
    return rows[0].id;
  }
  async as(user, sql, params = []) {
    return (await asUser(this.db, user, (tx) => tx.query(sql, params), { now: this.now })).rows;
  }
  async call(user, fn, ...args) {
    const places = args.map((a, i) => (a !== null && typeof a === 'object' ? `$${i + 1}::jsonb` : `$${i + 1}`)).join(', ');
    const rows = await this.as(user, `select public.${fn}(${places}) as value`, args);
    return rows[0].value;
  }
  async raw(sql, params = []) {
    return (await this.db.query(sql, params)).rows;
  }
  async league(owner, members = [], { approval = false, auto = false, goal = habitGoal } = {}) {
    const id = await this.call(owner, 'create_league', 'Test League', '', 'UTC', approval, auto);
    const [{ code }] = await this.as(owner, 'select code from public.invitations where league_id = $1', [id]);
    for (const m of members) await this.call(m, 'join_league', code);
    return { id, code, goal };
  }
  async season(owner, league, { weeks = 4, late = 0, review = 4, players = [], start = true, goals = {} } = {}) {
    const id = await this.call(owner, 'save_season', league.id, null, 'Season', weeks, START, '00:00', 6, '21:00', late, review);
    for (const p of players) await this.call(p, 'save_goal', id, goals[p] ?? habitGoal());
    if (start) await this.call(owner, 'start_season', id);
    return id;
  }
  async gameweek(season, number) {
    return (await this.raw('select * from public.gameweeks where season_id = $1 and number = $2', [season, number]))[0];
  }
  async checkin(user, season, number, values = {}) {
    const gw = await this.gameweek(season, number);
    return this.call(user, 'submit_checkin', gw.id, { workouts_done: 4, nutrition: 'full', habit_count: 10, ...values });
  }
}

export const habitGoal = (extra = {}) => ({
  category: 'maintenance', goal_type: 'habit', objective: 'Walk more', weekly_workouts: 4, nutrition_objective: 'Eat vegetables daily',
  metric_name: 'Walks', habit_full: 10, habit_partial: 5, ...extra,
});
export const cutGoal = (start, target, extra = {}) => ({
  category: 'cutting', goal_type: 'weight_change', objective: 'Lean out', weekly_workouts: 4, nutrition_objective: 'Balanced meals',
  start_weight: start, target_weight: target, ...extra,
});
