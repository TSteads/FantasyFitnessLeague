import { type Browser, expect, type Page, test } from '@playwright/test';
import { api, email, fillSignUp, newPerson, PASSWORD, people, png, reset, rpc, setClock, signUp } from './helpers';

// A group of friends doing what people really do: mistyping, double-clicking, refreshing, acting at the same moment and poking about.
// Each test stands alone on one shared league, "Playtesters", with five players in gameweek 1.
const TEAM = ['Nia', 'Omar', 'Pip', 'Quinn', 'Rae'];
let league = '', season = '', code = '', start = 0;
const week = (n: number) => api('Nia', `gameweeks?season_id=eq.${season}&number=eq.${n}`).then((r) => r.data[0]);
const at = (n: number, day: number, hour: number) => new Date(start + (((n - 1) * 7 + day) * 24 + hour) * 3_600_000);
const goal = { category: 'maintenance', goal_type: 'habit', objective: 'Walk more', weekly_workouts: 4, nutrition_objective: 'Vegetables daily', metric_name: 'Walks', habit_full: 10, habit_partial: 5 };
const main = (p: Page) => p.locator('#main, main').first();
const idOf = async (name: string) => (await api(name, `profiles?username=eq.${name}`)).data[0].id as string;

async function newLeague(owner: string, name: string, approval = false) {
  const id = await rpc(owner, 'create_league', { p_name: name, p_description: '', p_timezone: 'Europe/London', p_requires_approval: approval, p_auto_approve: false });
  return { id, code: (await api(owner, `invitations?league_id=eq.${id}`)).data[0].code as string };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  await reset();
  for (const name of TEAM) await signUp(browser, name);
  ({ id: league, code } = await newLeague('Nia', 'Playtesters'));
  for (const name of TEAM.slice(1)) await rpc(name, 'join_league', { p_code: code });
  const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  season = await rpc('Nia', 'save_season', { p_league: league, p_season: null, p_name: 'Season 1', p_weeks: 4, p_start_date: day, p_start_time: '00:00', p_deadline_day: 6, p_deadline_time: '21:00', p_late_hours: 12, p_review_weeks: 4 });
  start = Date.parse(`${day}T00:00:00Z`);
  for (const name of TEAM) await rpc(name, 'save_goal', { p_season: season, p_goal: goal });
  await rpc('Nia', 'start_season', { p_season: season });
  await setClock(at(1, 2, 12));
});
test.afterAll(async () => {
  await setClock(null);
  for (const [name, p] of Object.entries(people)) expect.soft(p.errors, `${name} saw script errors`).toEqual([]);
});
// Opens a page in the shared league, whichever league the player last looked at.
const open = async (name: string, path: string) => {
  const { page, context } = people[name];
  await context.addCookies([{ name: 'ffl_league', value: league, url: test.info().project.use.baseURL! }]);
  await page.goto(path);
  return page;
};

test.describe('accounts', () => {
  test('a taken username is refused whatever the capitals, and nothing typed is lost', async ({ browser }) => {
    const page = await newPerson(browser, 'copycat');
    await page.goto('/register');
    await fillSignUp(page, 'NIA', { email: 'copycat@example.test' });
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect.soft(main(page).getByText(/username is taken/i).first()).toBeVisible();
    expect.soft(page.url()).toContain('/register');
    if (page.url().includes('/register')) {
      await expect.soft(page.getByLabel('Username')).toHaveValue('NIA');
      await expect.soft(page.getByLabel('Email')).toHaveValue('copycat@example.test');
    }
  });

  test('the form says a name is taken or free before it is sent', async ({ browser }) => {
    const page = await newPerson(browser, 'typist');
    await page.goto('/register');
    await page.getByLabel('Username').fill('omar');
    await expect.soft(main(page).getByText(/taken/i)).toBeVisible();
    await page.getByLabel('Username').fill('nobody_has_this');
    await expect.soft(main(page).getByText(/available/i)).toBeVisible();
    await page.getByLabel('Username').fill('Admin');
    await expect.soft(main(page).getByText(/reserved/i)).toBeVisible();
  });

  test('five people register the same name at the same moment: one gets it', async ({ browser }) => {
    const pages = await Promise.all([0, 1, 2, 3, 4].map(async (i) => {
      const page = await newPerson(browser, `racer${i}`);
      await page.goto('/register');
      await fillSignUp(page, i % 2 ? 'SAMENAME' : 'samename', { email: `racer${i}@example.test` });
      return page;
    }));
    await Promise.all(pages.map((p) => p.getByRole('button', { name: 'Create account' }).click()));
    await Promise.all(pages.map((p) => expect(p.locator('body')).toContainText(/username is taken|You’re in/i)));
    expect.soft(pages.filter((p) => p.url().includes('/register')).length).toBe(4);
  });

  test('bad sign-up details are explained', async ({ browser }) => {
    const page = await newPerson(browser, 'fumbler');
    await page.goto('/register');
    await page.locator('form').evaluate((f: HTMLFormElement) => { f.noValidate = true; }); // as if the browser did not check
    for (const [name, mail, password, message] of [
      ['ab', 'f1@example.test', PASSWORD, /3 to 20/], ['has space', 'f1@example.test', PASSWORD, /3 to 20/], ['émile', 'f1@example.test', PASSWORD, /3 to 20/],
      ['fumbler', 'f1@example.test', 'short', /8 characters/], ['fumbler', email('Nia'), PASSWORD, /already an account/],
    ] as const) {
      await fillSignUp(page, name, { email: mail, password });
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect.soft(main(page).getByRole('alert').filter({ hasText: message }), name).toBeVisible();
    }
  });

  test('new players are reminded to keep their details safe', async ({ browser }) => {
    const page = await newPerson(browser, 'Newbie');
    await page.goto('/register');
    await fillSignUp(page, 'Newbie');
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.waitForURL((u) => u.pathname !== '/register');
    await expect.soft(page.getByText(/password manager/i)).toBeVisible();
    await expect.soft(page.getByText('newbie@example.test')).toBeVisible();
    await expect.soft(page.getByText(PASSWORD)).toHaveCount(0);
  });

  test('logging in: wrong password keeps the email, and you land where you were going', async ({ browser }) => {
    const page = await newPerson(browser, 'NiaAgain');
    await page.goto('/fixtures');
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByLabel('Email').fill(email('Nia'));
    await page.locator('input[name=password]').fill('wrong-password');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect.soft(main(page).getByText('do not match')).toBeVisible();
    await expect.soft(page.getByLabel('Email')).toHaveValue(email('Nia'));
    await page.getByLabel('Email').fill(email('Nia'));
    await page.locator('input[name=password]').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/fixtures/);
    await page.goto('/login');
    await expect.soft(page).toHaveURL(/\/home/);
  });

  test('renaming: taken, reserved and freed names', async () => {
    const page = await open('Rae', '/settings');
    await page.getByLabel('Username').fill('pip');
    await page.getByLabel('Bio').fill('Typed before the mistake');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect.soft(main(page).getByText(/taken/i).first()).toBeVisible();
    await expect.soft(page.getByLabel('Bio')).toHaveValue('Typed before the mistake');
    await rpc('Rae', 'update_profile', { p_username: 'Rae_2', p_display_name: 'Rae', p_bio: '' });
    // The old name cannot be picked up by somebody pretending to be Rae.
    const grab = await api('Quinn', 'rpc/update_profile', { method: 'POST', body: { p_username: 'rae', p_display_name: 'Quinn', p_bio: '' } });
    expect.soft(grab.status).toBe(400);
    await rpc('Rae', 'update_profile', { p_username: 'Rae', p_display_name: 'Rae', p_bio: '' });
  });

  test('a display name cannot be blank, invisible or pass for someone else', async () => {
    const save = (name: string) => api('Quinn', 'rpc/update_profile', { method: 'POST', body: { p_username: 'Quinn', p_display_name: name, p_bio: '' } });
    expect.soft((await save('\u200b\u200b')).status).toBe(400);
    expect.soft((await save('   ')).status).toBe(400);
    expect.soft((await save('Nia')).status).toBe(200);
    const page = await open('Omar', '/league');
    await expect.soft(page.getByRole('row').filter({ hasText: '@Quinn' })).toHaveCount(1); // two people called Nia can be told apart
    await save('Quinn');
  });

  test('logging out elsewhere: the next action asks you to log in, without losing the page', async ({ browser }) => {
    const page = await signUp(browser, 'Leaver');
    await page.goto('/leagues/new');
    await page.getByLabel('League name').fill('Typed and waiting');
    await people.Leaver.context.clearCookies();
    await page.getByRole('button', { name: 'Create league' }).click();
    await expect.soft(page.getByText(/log in/i).first()).toBeVisible();
  });
});

test.describe('leagues and invitations', () => {
  test('ask, be declined, ask again, be let in, leave and come back', async ({ browser }) => {
    const sam = await signUp(browser, 'Sam');
    const l = await newLeague('Omar', 'By Invitation', true);
    await sam.goto(`/join/${l.code}`);
    await expect.soft(sam.getByRole('link', { name: /not now/i })).toBeVisible();
    await sam.getByRole('button', { name: 'Ask to join' }).click();
    await expect(main(sam).getByText('Request sent')).toBeVisible();
    expect((await api('Sam', `seasons?league_id=eq.${l.id}`)).data).toEqual([]);
    const decide = async (button: string) => {
      const omar = people.Omar.page;
      await omar.goto('/leagues');
      const choose = omar.getByRole('listitem').filter({ hasText: 'By Invitation' }).getByRole('button', { name: 'Open' });
      if (await choose.count()) { await choose.click(); await omar.waitForURL('**/home'); }
      await omar.goto('/admin/members');
      await omar.getByRole('button', { name: button, exact: true }).click();
      await expect(omar.getByRole('button', { name: button, exact: true })).toHaveCount(0);
    };
    await decide('Decline');
    await sam.goto('/notifications');
    await expect.soft(main(sam).getByText(/declined/i)).toBeVisible();
    await sam.goto(`/join/${l.code}`);
    await sam.getByRole('button', { name: 'Ask to join' }).click();
    await expect(main(sam).getByText('Request sent')).toBeVisible();
    await decide('Approve');
    await sam.goto('/leagues');
    await sam.getByRole('button', { name: 'Leave' }).click();
    await sam.getByRole('dialog').getByRole('button', { name: 'Leave league' }).click();
    await expect(main(sam).getByText('You are not in a league yet')).toBeVisible();
    await sam.goto(`/join/${l.code}`);
    await expect(sam.getByRole('button', { name: 'Ask to join' })).toBeVisible();
  });

  test('two people cannot both use a single-use invitation', async ({ browser }) => {
    const l = await newLeague('Omar', 'Just One');
    const single = await rpc('Omar', 'create_invitation', { p_league: l.id, p_max_uses: 1, p_expires_days: null });
    await signUp(browser, 'Tess'); await signUp(browser, 'Uma');
    const r = await Promise.all(['Tess', 'Uma'].map((n) => rpc(n, 'join_league', { p_code: single })));
    expect(r.filter((x) => x.error)).toHaveLength(1);
  });

  test('a double click creates one league', async ({ browser }) => {
    const page = await signUp(browser, 'Vic');
    await page.goto('/leagues/new');
    await page.getByLabel('League name').fill('Once Only');
    await page.getByRole('button', { name: 'Create league' }).dblclick();
    await expect(page.getByText('Once Only is ready')).toBeVisible();
    expect((await api('Vic', 'leagues?select=name')).data).toHaveLength(1);
  });

  test('leaving mid-season and coming back: you carry on playing', async ({ browser }) => {
    void browser; // signed in already
    await rpc('Pip', 'leave_league', { p_league: league });
    const page = await open('Pip', '/home');
    await expect.soft(page.getByRole('heading', { name: 'Welcome, Pip' })).toBeVisible();
    expect((await api('Pip', `season_players?season_id=eq.${season}`)).data).toEqual([]);
    await rpc('Pip', 'join_league', { p_code: code });
    await page.goto('/check-in');
    await expect.soft(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  });
});

test.describe('check-ins', () => {
  const toReview = async (page: Page) => {
    await main(page).getByText('Yes', { exact: true }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel(/Walks this week/).fill('10');
    await page.getByRole('button', { name: 'Continue' }).click();
  };
  test('a refresh half way does not lose what was typed', async () => {
    const page = await open('Quinn', '/check-in');
    await toReview(page);
    await page.getByLabel('Notes').fill('Half a story');
    await page.reload();
    await expect.soft(main(page).getByText('Extras').first()).toBeVisible();
    await expect.soft(page.getByLabel('Notes')).toHaveValue('Half a story');
  });
  test('a double tap on Continue does not send the check-in unread', async () => {
    const page = await open('Omar', '/check-in');
    await toReview(page);
    await page.getByRole('button', { name: 'Continue' }).dblclick();
    await page.waitForTimeout(800);
    expect.soft((await api('Omar', `checkins?season_id=eq.${season}`)).data).toEqual([]);
  });
  test('everyone checks in at once and every table agrees', async () => {
    const w = await week(1);
    const walks: Record<string, number> = { Nia: 10, Omar: 6, Pip: 10, Quinn: 2, Rae: 10 };
    // Each player sends the same form twice at the same time, as an impatient phone would.
    await Promise.all(TEAM.flatMap((n) => [0, 1].map(() => rpc(n, 'submit_checkin', { p_gameweek: w.id, p_payload: { workouts_done: n === 'Rae' ? 2 : 4, nutrition: 'full', habit_count: walks[n] } }))));
    for (const n of TEAM) expect((await api(n, `checkins?season_id=eq.${season}&user_id=eq.${await idOf(n)}`)).data).toHaveLength(1);
    await setClock(at(2, 0, 12));
    const mine = (await api('Nia', `checkins?season_id=eq.${season}`)).data as { id: string }[];
    expect(mine).toHaveLength(5);
    // Approve everything twice over, all together.
    const results = await Promise.all([0, 1].flatMap(() => mine.map((c) => api('Nia', 'rpc/approve_checkin', { method: 'POST', body: { p_checkin: c.id } }))));
    expect(results.filter((r) => r.status === 200)).toHaveLength(5);
    const tables = await Promise.all(TEAM.map((n) => rpc(n, 'get_standings', { p_season: season })));
    for (const t of tables) expect(t).toEqual(tables[0]);
    const points = Object.fromEntries(tables[0].map((r: { user_id: string; fitness_points: number }) => [r.user_id, r.fitness_points]));
    expect(points[await idOf('Nia')]).toBe(20); expect(points[await idOf('Omar')]).toBe(15); expect(points[await idOf('Quinn')]).toBe(10); expect(points[await idOf('Rae')]).toBe(18);
    const seen = await Promise.all(TEAM.map(async (n) => { const p = await open(n, '/league'); return p.getByRole('row').allInnerTexts(); }));
    for (const s of seen) expect(s).toEqual(seen[0]);
  });
  test('an edit sent in the same instant as an approval leaves one consistent result', async () => {
    const w = await week(2);
    await setClock(at(2, 2, 12));
    const body = { p_gameweek: w.id, p_payload: { workouts_done: 4, nutrition: 'full', habit_count: 10 } };
    const id = await rpc('Omar', 'submit_checkin', body);
    await Promise.allSettled([rpc('Nia', 'approve_checkin', { p_checkin: id }), rpc('Omar', 'submit_checkin', { ...body, p_payload: { ...body.p_payload, habit_count: 1 } })]);
    const [c] = (await api('Omar', `checkins?id=eq.${id}`)).data;
    const s = (await api('Nia', `scores?checkin_id=eq.${id}`)).data;
    if (c.status === 'approved') expect(s[0].total).toBe(c.provisional.total); else expect(s).toEqual([]);
  });
});

test.describe('getting around', () => {
  test('a notification opens its own league and is then read', async () => {
    const other = await newLeague('Rae', 'Other League');
    void other;
    const page = await open('Rae', '/leagues');
    await page.getByRole('listitem').filter({ hasText: 'Other League' }).getByRole('button', { name: 'Open' }).click();
    await page.waitForURL('**/home');
    await page.goto('/notifications');
    await main(page).getByText(/Gameweek \d is open/).first().click();
    await page.waitForURL('**/check-in');
    await expect.soft(page.getByLabel('Current league')).toHaveValue(league);
    await page.goto('/notifications');
    await expect.soft(main(page).getByRole('listitem').filter({ hasText: /Gameweek \d is open/ }).first().getByText('Unread')).toHaveCount(0);
  });
  test('wrong addresses get a clear answer, not an error', async () => {
    const page = await open('Nia', '/home');
    for (const [path, text] of [['/players/not-a-player', 'Offside'], ['/players/00000000-0000-4000-8000-000000000000', 'Offside'], ['/seasons/nope', 'Offside'], ['/fixtures?gw=999', /Gameweek \d/], ['/fixtures?gw=abc', /Gameweek \d/], ['/admin?gw=-1', /Gameweek \d/], ['/league?table=zzz', 'Playtesters'], ['/join/ZZZZZZZZ', 'Invitation not found'], ['/join/%20', 'Invitation not found'], ['/stats?x=1', 'Statistics']] as const) {
      await page.goto(path);
      await expect.soft(main(page).getByRole('heading', { name: text }).first(), path).toBeVisible();
      await expect.soft(page.getByText('This page did not load'), path).toHaveCount(0);
    }
  });
  test('a page left open shows what others have done, and never while you type', async ({ browser }) => {
    const watcher = await newPerson(browser, 'Watcher', { storageState: await people.Nia.context.storageState() });
    await watcher.clock.install();
    await watcher.context().addCookies([{ name: 'ffl_league', value: league, url: test.info().project.use.baseURL! }]);
    await watcher.goto('/league/members');
    await expect(main(watcher).getByText('Rae', { exact: true })).toBeVisible();
    const rename = (to: string) => rpc('Rae', 'update_profile', { p_username: 'Rae', p_display_name: to, p_bio: '' });
    await rename('Rae the Second');
    try {
      await watcher.clock.fastForward(61_000);
      await expect(main(watcher).getByText('Rae the Second')).toBeVisible();
      await watcher.goto('/settings');
      await watcher.getByLabel('Bio').fill('Half a sentence');
      await watcher.clock.fastForward(61_000);
      await expect(watcher.getByLabel('Bio')).toHaveValue('Half a sentence');
    } finally { await rename('Rae'); }
  });
  test('the chosen table is remembered and passwords can be checked before sending', async ({ browser }) => {
    const page = await open('Nia', '/league');
    await main(page).getByRole('link', { name: 'Head-to-head' }).click();
    await page.waitForURL('**table=h2h');
    await page.goto('/league');
    await expect.soft(main(page).getByRole('link', { name: 'Head-to-head' })).toHaveAttribute('aria-current', 'page');
    await main(page).getByRole('link', { name: 'Fitness points' }).click();
    await page.waitForURL('**table=overall');
    const guest = await newPerson(browser, 'Guest');
    await guest.goto('/login');
    const box = guest.locator('input[name=password]');
    await box.fill('something');
    await guest.getByRole('button', { name: 'Show password' }).click();
    await expect.soft(box).toHaveAttribute('type', 'text');
    await guest.getByRole('button', { name: 'Hide password' }).click();
    await expect.soft(box).toHaveAttribute('type', 'password');
  });
  test('a dialog takes keyboard focus and gives it back', async () => {
    const page = await open('Nia', '/settings');
    const button = main(page).getByRole('button', { name: 'Delete body data' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
  });
  test('each player page is named in the browser tab', async () => {
    const page = await open('Nia', `/players/${await idOf('Omar')}`);
    await expect.soft(page).toHaveTitle(/Omar/);
  });
  test('awkward names stay inside the page on a small phone', async ({ browser }) => {
    const page = await newPerson(browser, 'Longname', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
    await page.goto('/register');
    await fillSignUp(page, 'W'.repeat(20), { email: 'longname@example.test' });
    await page.getByLabel('Display name').fill('<b>W</b>'.padEnd(40, 'W'));
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.waitForURL((u) => u.pathname !== '/register');
    await page.goto('/leagues/new');
    await page.getByLabel('League name').fill('L'.repeat(50));
    await page.getByRole('button', { name: 'Create league' }).click();
    await page.waitForURL('**/admin/members**');
    for (const path of ['/home', '/leagues', '/admin/members', '/settings', '/profile', '/league', '/league/members', '/admin/season', '/admin/log']) {
      await page.goto(path);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320);
    }
    // The same in a season under way, where two players have picked one very long name.
    const rename = (who: string, to: string) => rpc(who, 'update_profile', { p_username: who, p_display_name: to, p_bio: '' });
    const { page: omar } = people.Omar;
    try {
      for (const who of ['Omar', 'Pip']) await rename(who, 'M'.repeat(40));
      await omar.setViewportSize({ width: 320, height: 640 });
      for (const path of ['/home', '/league', '/league?table=h2h', '/league/members', '/league/awards', '/fixtures', '/stats', '/check-in', '/check-in/history', '/goals', `/players/${await idOf('Pip')}`, '/notifications']) {
        await open('Omar', path);
        await expect.soft(main(omar).locator('.skeleton'), path).toHaveCount(0);
        expect.soft(await omar.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320);
      }
    } finally {
      for (const who of ['Omar', 'Pip']) await rename(who, who);
      await omar.setViewportSize({ width: 1280, height: 720 });
    }
  });
});

test.describe('privacy', () => {
  test('an outsider or ordinary member cannot do or see what they should not', async ({ browser }) => {
    await signUp(browser, 'Mallory');
    const nia = await idOf('Nia'), members = (await api('Nia', `league_members?league_id=eq.${league}`)).data as { id: string; user_id: string }[];
    const target = members.find((m) => m.user_id === nia)!.id;
    for (const who of ['Mallory', 'Omar']) {
      for (const [fn, body] of [
        ['remove_member', { p_member: target }], ['set_member_role', { p_member: target, p_role: 'member' }], ['transfer_ownership', { p_member: target }], ['end_season', { p_season: season }],
        ['update_league', { p_league: league, p_name: 'Hacked', p_description: '', p_timezone: 'Europe/London', p_requires_approval: false, p_auto_approve: true }],
        ['create_invitation', { p_league: league }], ['set_scoring', { p_league: league, p_goal: 1, p_partial: 1, p_workouts: 1, p_nutrition: 1, p_checkin: 1 }], ['archive_league', { p_league: league, p_archived: true }],
      ] as [string, Record<string, unknown>][]) expect((await api(who, `rpc/${fn}`, { method: 'POST', body })).status, `${who} ${fn}`).toBeGreaterThanOrEqual(400);
      for (const table of ['checkin_private', 'goal_private', 'strength_logs', 'checkin_photos', 'privacy_settings', 'notifications']) expect((await api(who, `${table}?user_id=eq.${nia}`)).data, `${who} ${table}`).toEqual([]);
      expect((await api(who, `checkins?user_id=eq.${nia}`)).data).toEqual([]);
    }
    for (const fn of ['get_standings', 'category_battle']) expect((await api('Mallory', `rpc/${fn}`, { method: 'POST', body: { p_season: season } })).status).toBeGreaterThanOrEqual(400);
    expect((await api('Mallory', 'rpc/player_progress', { method: 'POST', body: { p_user: nia, p_season: season } })).status).toBeGreaterThanOrEqual(400);
    expect((await api('Mallory', 'profiles?select=id')).data).toHaveLength(1);
    const page = await open('Mallory', '/admin/members');
    await expect(page.getByText('Playtesters')).toHaveCount(0);
    void png;
  });
});
