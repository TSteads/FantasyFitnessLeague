import { beforeAll, describe, expect, test } from 'vitest';
import { World, at, cutGoal } from './helpers.mjs';
import { asUser } from '../dev/database.mjs';

let w, owner, admin, member, rival, outsider, league, season, checkin;
beforeAll(async () => {
  w = await World.create();
  [owner, admin, member, rival, outsider] = [await w.user('owner'), await w.user('deputy'), await w.user('member'), await w.user('rival'), await w.user('outsider')];
  league = await w.league(owner, [admin, member, rival]);
  const [m] = await w.as(owner, 'select id from public.league_members where user_id = $1', [admin]);
  await w.call(owner, 'set_member_role', m.id, 'admin');
  season = await w.season(owner, league, { players: [owner, admin, member, rival], goals: { [member]: cutGoal(90, 88) } });
  w.now = at(1);
  checkin = await w.checkin(member, season, 1, { weight_kg: 89.7, notes: 'private note', measurements: { waist: 90 }, strength: [{ exercise: 'Bench', weight_kg: 60, reps: 5 }] });
  await w.call(member, 'add_photo', checkin, `${member}/one.jpg`);
});
const count = async (user, table, where = 'true') => (await w.as(user, `select count(*)::int n from public.${table} where ${where}`))[0].n;

test('every table has row level security and no client can write directly', async () => {
  const tables = await w.raw(`select c.relname, c.relrowsecurity from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`);
  expect(tables.length).toBeGreaterThan(25);
  for (const t of tables) {
    expect(t.relrowsecurity, t.relname).toBe(true);
    for (const role of ['anon', 'authenticated']) {
      const [g] = await w.raw(`select has_table_privilege($1, $2, 'insert') or has_table_privilege($1, $2, 'update') or has_table_privilege($1, $2, 'delete') or has_table_privilege($1, $2, 'truncate') as can`, [role, `public.${t.relname}`]);
      expect(g.can, `${role} on ${t.relname}`).toBe(false);
    }
  }
});
test('anonymous visitors can only ask whether a username is free', async () => {
  const [f] = await w.raw(`select array_agg(p.proname::text) names from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and has_function_privilege('anon', p.oid, 'execute')`);
  expect(f.names).toEqual(['username_status']);
  await expect(asUser(w.db, null, (tx) => tx.query('select * from public.profiles'), { role: 'anon' })).rejects.toThrow(/permission denied/);
});
test('the engine cannot be called directly', async () => {
  for (const sql of [`select private.write_score('${checkin}', '${member}')`, `select private.finalise_gameweek('${checkin}', null)`, `select private.build_demo('${member}')`, `select private.notify('${rival}', null, 'x', '', '/')`]) {
    await expect(w.as(member, sql)).rejects.toThrow(/permission denied/);
  }
  await expect(w.as(member, 'update public.scores set goal_points = 10')).rejects.toThrow(/permission denied/);
});

test('outsiders see nothing of a private league', async () => {
  for (const t of ['leagues', 'league_members', 'seasons', 'gameweeks', 'season_players', 'fixtures', 'scores', 'checkins', 'goals', 'activity_events', 'audit_logs', 'invitations', 'scoring_configs']) {
    expect(await count(outsider, t), t).toBe(0);
  }
  expect(await count(outsider, 'profiles', 'not is_demo')).toBe(1);
  await expect(w.as(outsider, 'select * from public.get_standings($1)', [season])).rejects.toThrow(/not in this league/);
  await expect(w.call(outsider, 'player_progress', member, season)).rejects.toThrow(/not found/);
  await expect(w.call(outsider, 'save_goal', season, cutGoal(90, 88))).rejects.toThrow(/Join the league/);
});

test('rivals and administrators never read body numbers directly', async () => {
  for (const u of [rival, admin, owner]) for (const t of ['checkin_private', 'goal_private', 'checkin_photos', 'strength_logs', 'checkin_revision_private']) {
    expect(await count(u, t, `user_id = '${member}'`), t).toBe(0);
  }
  expect(await count(member, 'checkin_private')).toBe(1);
  expect(await count(rival, 'checkins', `user_id = '${member}'`)).toBe(0);
  expect(await count(admin, 'checkins', `user_id = '${member}'`)).toBe(1);
});
test('sharing follows each privacy setting', async () => {
  const see = async (u) => { const p = await w.call(u, 'player_progress', member, season); return { w: p.weeks[0]?.weight ?? null, m: p.weeks[0]?.measurements ?? null, s: p.strength, ph: p.photos?.length ?? null }; };
  expect(await see(rival)).toEqual({ w: null, m: null, s: null, ph: null });
  const asAdmin = await see(admin);
  expect(asAdmin.w).toBeNull(); expect(asAdmin.s.length).toBe(1);
  await w.call(member, 'update_privacy', 'admins', 'private', 'league', 'league');
  expect((await see(rival)).w).toBeNull(); expect((await see(rival)).ph).toBe(1); expect((await see(rival)).s.length).toBe(1);
  expect((await see(admin)).w).toBe(89.7); expect((await see(admin)).m).toBeNull();
  expect(await see(member)).toMatchObject({ w: 89.7, m: { waist: 90 }, ph: 1 });
  await expect(w.call(member, 'update_privacy', 'everyone', 'private', 'private', 'private')).rejects.toThrow();
  await w.call(member, 'update_privacy', 'private', 'private', 'private', 'private');
});
test('photo files follow the same rule in storage', async () => {
  await w.raw(`insert into storage.objects (bucket_id, name) values ('progress-photos', $1)`, [`${member}/one.jpg`]);
  const visible = async (u) => (await w.as(u, `select count(*)::int n from storage.objects where bucket_id = 'progress-photos'`))[0].n;
  expect(await visible(member)).toBe(1); expect(await visible(rival)).toBe(0); expect(await visible(admin)).toBe(0);
  await w.call(member, 'update_privacy', 'private', 'private', 'league', 'private');
  expect(await visible(rival)).toBe(1); expect(await visible(outsider)).toBe(0);
  await w.call(member, 'update_privacy', 'private', 'private', 'private', 'private');
  await expect(w.as(rival, `insert into storage.objects (bucket_id, name) values ('progress-photos', $1)`, [`${member}/fake.jpg`])).rejects.toThrow(/row-level security/);
  await expect(w.call(rival, 'add_photo', checkin, `${rival}/x.jpg`)).rejects.toThrow(/not found/);
  await expect(w.call(rival, 'set_avatar', `${member}/x.jpg`)).rejects.toThrow(/Invalid/);
});

describe('roles', () => {
  const memberId = async (u) => (await w.raw('select id from public.league_members where league_id = $1 and user_id = $2', [league.id, u]))[0].id;
  test('members cannot use administration', async () => {
    const gw = await w.gameweek(season, 1);
    for (const [fn, ...args] of [['approve_checkin', checkin], ['approve_all', gw.id], ['set_scoring', league.id, 50, 5, 4, 4, 2], ['end_season', season],
      ['remove_member', await memberId(rival)], ['create_invitation', league.id, null, null], ['update_league', league.id, 'Hacked', '', 'UTC', false, true], ['archive_season', season, true]]) {
      await expect(w.call(member, fn, ...args), fn).rejects.toThrow(/administrator/);
    }
    await expect(w.call(member, 'set_member_role', await memberId(member), 'admin')).rejects.toThrow(/owner/);
    expect(await count(member, 'audit_logs')).toBe(0);
    expect(await count(member, 'invitations')).toBe(0);
  });
  test('administrators manage only their own league and cannot overrule the owner', async () => {
    const other = await w.league(outsider);
    await expect(w.call(owner, 'set_scoring', other.id, 10, 5, 4, 4, 2)).rejects.toThrow(/administrator/);
    await expect(w.call(admin, 'remove_member', await memberId(owner))).rejects.toThrow(/owner cannot/);
    await expect(w.call(admin, 'set_member_role', await memberId(member), 'admin')).rejects.toThrow(/owner/);
    await expect(w.call(admin, 'transfer_ownership', await memberId(admin))).rejects.toThrow(/owner/);
    await expect(w.call(admin, 'archive_league', league.id, true)).rejects.toThrow(/owner/);
  });
  test('with two administrators, nobody approves their own check-in', async () => {
    const mine = await w.checkin(admin, season, 1);
    await expect(w.call(admin, 'approve_checkin', mine)).rejects.toThrow(/Another administrator/);
    await expect(w.call(admin, 'correct_checkin', mine, 4, 'full', 'full', true, 'mine')).rejects.toThrow(/Another administrator/);
    await w.call(owner, 'approve_checkin', mine);
  });
  test('nobody submits for someone else', async () => {
    const gw = await w.gameweek(season, 1);
    await w.call(rival, 'submit_checkin', gw.id, { workouts_done: 4, nutrition: 'full', habit_count: 10, user_id: member });
    expect((await w.raw('select workouts_done from public.checkins where id = $1', [checkin]))[0].workouts_done).toBe(4);
    expect(await count(rival, 'checkins')).toBe(1);
  });
  test('ownership can be handed over', async () => {
    await w.call(owner, 'transfer_ownership', await memberId(admin));
    expect((await w.raw('select owner_id from public.leagues where id = $1', [league.id]))[0].owner_id).toBe(admin);
    await w.call(admin, 'transfer_ownership', await memberId(owner));
  });
});

describe('joining', () => {
  test('approval, rejection, removal and revoked codes', async () => {
    const [o, x, y] = [await w.user('own1'), await w.user('ask1'), await w.user('ask2')];
    const l = await w.league(o, [], { approval: true });
    expect(await w.call(x, 'preview_invitation', l.code.toLowerCase())).toMatchObject({ name: 'Test League', members: 1, requires_approval: true });
    expect(await w.call(x, 'join_league', l.code)).toMatchObject({ status: 'pending' });
    expect(await count(x, 'league_members', `league_id = '${l.id}'`)).toBe(1);
    expect(await count(x, 'seasons', `league_id = '${l.id}'`)).toBe(0);
    const [req] = await w.as(o, `select id from public.league_members where status = 'pending'`);
    await expect(w.call(x, 'decide_membership', req.id, true)).rejects.toThrow(/administrator/);
    await w.call(o, 'decide_membership', req.id, true);
    expect(await count(x, 'leagues', `id = '${l.id}'`)).toBe(1);
    await w.call(o, 'update_league', l.id, 'Test League', '', 'UTC', false, false);
    await w.call(o, 'remove_member', req.id);
    expect(await count(x, 'leagues', `id = '${l.id}'`)).toBe(0);
    expect(await w.call(x, 'join_league', l.code)).toMatchObject({ status: 'pending' }); // removed players need approval again
    const [inv] = await w.as(o, 'select id from public.invitations where league_id = $1', [l.id]);
    await w.call(o, 'revoke_invitation', inv.id);
    expect((await w.call(y, 'join_league', l.code)).error).toMatch(/not valid/);
    const once = await w.call(o, 'create_invitation', l.id, 1, 7);
    expect(await w.call(y, 'join_league', once)).toMatchObject({ status: 'active' });
    expect((await w.call(rival, 'join_league', once)).error).toMatch(/not valid/);
  });
  test('codes cannot be guessed by brute force', async () => {
    const g = await w.user('guesser');
    for (let i = 0; i < 20; i++) await w.call(g, 'join_league', 'AAAAAAA' + 'ABCDEFGHJKLMNPQRSTUV'[i]);
    expect((await w.call(g, 'join_league', league.code)).error).toMatch(/Too many/);
  });
});

describe('deleting personal data', () => {
  test('body data goes, points stay', async () => {
    await w.call(owner, 'approve_checkin', checkin);
    await w.call(member, 'erase_body_data');
    expect((await w.raw('select weight_kg, notes, measurements from public.checkin_private where checkin_id = $1', [checkin]))[0]).toEqual({ weight_kg: null, notes: null, measurements: {} });
    expect(await count(member, 'checkin_photos')).toBe(0);
    expect(await count(member, 'checkin_revision_private')).toBe(0);
    expect(await count(member, 'scores', `user_id = '${member}'`)).toBe(1);
  });
  test('an account can be deleted without breaking league history', async () => {
    await expect(w.call(owner, 'delete_my_account')).rejects.toThrow(/Transfer ownership/);
    await w.call(member, 'delete_my_account');
    expect((await w.raw('select count(*)::int n from auth.users where id = $1', [member]))[0].n).toBe(0);
    expect((await w.as(owner, 'select display_name from public.profiles where id = $1', [member]))[0].display_name).toBe('Former player');
    expect((await w.as(owner, 'select * from public.get_standings($1)', [season])).length).toBe(4);
  });
});
