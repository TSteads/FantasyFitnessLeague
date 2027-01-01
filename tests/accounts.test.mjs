import { beforeAll, expect, test } from 'vitest';
import { World, at, habitGoal } from './helpers.mjs';
import { asUser } from '../dev/database.mjs';

let w, ann, ben, cat;
beforeAll(async () => { w = await World.create(); [ann, ben, cat] = [await w.user('Ann'), await w.user('Ben'), await w.user('Cat')]; });
const status = (name, user = null) => asUser(w.db, user, (tx) => tx.query('select public.username_status($1) s', [name]), { role: user ? 'authenticated' : 'anon' }).then((r) => r.rows[0].s);
const rename = (user, name, display = 'Someone') => w.call(user, 'update_profile', name, display, '');

test('the sign-up form can ask whether a name is free', async () => {
  expect(await status('ann')).toBe('taken');
  expect(await status('ANN')).toBe('taken');
  expect(await status('Dan')).toBe('free');
  expect(await status('big_tom')).toBe('taken'); // demo players count too
  for (const bad of ['ab', 'a b c', 'émile', 'x'.repeat(21), '', 'drop;table']) expect(await status(bad), bad).toBe('invalid');
  for (const r of ['admin', 'Admin_1', 'FFL', 'ffl_official', 'support99', 'former_abc']) expect(await status(r), r).toBe('reserved');
  expect(await status('ann', ann)).toBe('free'); // it is her own
});
test('a sign-up with a taken, reserved or malformed name is refused and leaves nothing behind', async () => {
  for (const [name, why] of [['aNN', /taken/], ['admin', /reserved/], ['no spaces', /3 to 20/], ['a', /3 to 20/]]) await expect(w.user(name), name).rejects.toThrow(why);
  expect(await w.raw('select count(*)::int n from auth.users')).toEqual([{ n: 3 }]);
});
test('an account made without a name still gets a unique one', async () => {
  const [u] = await w.raw(`insert into auth.users (email) values ('bare@example.test') returning id`);
  expect((await w.raw('select username from public.profiles where id = $1', [u.id]))[0].username).toMatch(/^player\d{9}$/);
});
test('a name given up is kept for its owner, and nobody can collect names', async () => {
  await rename(ben, 'Benny');
  await expect(rename(cat, 'ben')).rejects.toThrow(/taken/);
  await expect(w.user('bEN')).rejects.toThrow(/taken/);
  await rename(ben, 'BEN'); // back again, in capitals
  expect(await status('benny')).toBe('taken');
  await rename(ben, 'Ben_b'); await rename(ben, 'Ben_c');
  await expect(rename(ben, 'Ben_d')).rejects.toThrow(/three times/);
  await rename(ben, 'ben_C'); // only the capitals change, so it does not count
  await rename(ben, 'Ben'); // and his own held name is always open to him
  await w.raw(`update private.held_usernames set released_at = now() - interval '91 days'`);
  expect(await status('benny')).toBe('free');
});
test('display names cannot be blank or hide invisible characters', async () => {
  for (const blank of ['', '   ', '\u200b\u200b', '\u2800', '\u200d \u200c', '\u3164']) await expect(rename(cat, 'Cat', blank), JSON.stringify(blank)).rejects.toThrow(/display name/);
  await rename(cat, 'Cat', '  An\u200bn \n  Lee ');
  expect((await w.raw('select display_name from public.profiles where id = $1', [cat]))[0].display_name).toBe('Ann Lee');
  await rename(cat, 'Cat', 'Zoë 👩‍🚀 李');
  expect((await w.raw('select display_name from public.profiles where id = $1', [cat]))[0].display_name).toBe('Zoë 👩‍🚀 李');
});
test('deleting an account frees its names', async () => {
  const gone = await w.user('Gone');
  await rename(gone, 'Gone2');
  await w.call(gone, 'delete_my_account');
  expect([await status('gone'), await status('gone2')]).toEqual(['free', 'free']);
});
test('coming back mid-season carries on, with missed weeks at 0', async () => {
  const league = await w.league(ann, [ben, cat]);
  const season = await w.season(ann, league, { weeks: 3, players: [ann, ben, cat], goals: { [ann]: habitGoal() } });
  w.now = at(1); await w.checkin(ann, season, 1); await w.checkin(ben, season, 1);
  await w.call(ben, 'leave_league', league.id);
  w.now = at(2);
  for (const id of (await w.raw(`select id from public.checkins where season_id = $1`, [season]))) await w.call(ann, 'approve_checkin', id.id);
  await w.call(ann, 'sync_league', league.id);
  w.now = at(3); await w.call(ann, 'sync_league', league.id);
  await w.call(ben, 'join_league', league.code);
  await w.checkin(ben, season, 3);
  const rows = await w.as(ann, 'select * from public.get_standings($1)', [season]);
  const row = rows.find((r) => r.user_id === ben);
  expect(row.player_status).toBe('active');
  expect(Number(row.fitness_points)).toBe(20); // week 1 kept, week 2 missed
});
test('a declined request is explained, and reading a notification is private', async () => {
  const league = await w.league(ann, [], { approval: true });
  await w.call(cat, 'join_league', league.code);
  const [m] = await w.as(ann, 'select id from public.league_members where league_id = $1 and user_id = $2', [league.id, cat]);
  await w.call(ann, 'decide_membership', m.id, false);
  const [n] = await w.as(cat, `select * from public.notifications where title like '%declined%'`);
  await w.as(ann, 'select public.read_notification($1)', [n.id]);
  expect((await w.as(cat, 'select read_at from public.notifications where id = $1', [n.id]))[0].read_at).toBeNull();
  await w.as(cat, 'select public.read_notification($1)', [n.id]);
  expect((await w.as(cat, 'select read_at from public.notifications where id = $1', [n.id]))[0].read_at).not.toBeNull();
});
