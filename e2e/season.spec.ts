import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';

// One league, four friends and an outsider, from sign-up to champions. Later tests build on earlier ones.
test.describe.configure({ mode: 'serial' });

const API = 'http://localhost:54322';
const PASSWORD = 'correct-horse-9';
const people: Record<string, { page: Page; context: BrowserContext }> = {};
const email = (name: string) => `${name.toLowerCase()}@example.test`;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAA8CAIAAACb22+3AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAWklEQVRYhe3YwQkAIBADQXtKcekpVVqGPgb8C6IOtyfrk3VsPEcdl6ue03wg8WUWEsNisTgsBovF4rAYLJoWazCfFBHxpXLTBLZIihVRg8VicVgMFovF/cfiBbiXdDXElTggAAAAAElFTkSuQmCC', 'base64');
let code = '';
let start = 0; // first moment of gameweek 1

const at = (week: number, day: number, hour: number) => new Date(start + (((week - 1) * 7 + day) * 24 + hour) * 3_600_000);
const clock = async (now: Date) => { await fetch(`${API}/local/now`, { method: 'POST', body: JSON.stringify({ now: now.toISOString() }) }); };
const toast = (page: Page, text: string | RegExp) => expect(page.getByText(text).first()).toBeVisible();

async function signUp(browser: Browser, name: string, path = '/register') {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  people[name] = { page, context };
  await page.goto(path);
  if (!page.url().includes('/register')) await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Email').fill(email(name));
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/register'));
  return page;
}

async function checkIn(name: string, o: { workouts?: number; nutrition?: 'Yes' | 'Mostly' | 'No'; goal: string; photo?: boolean }) {
  const { page } = people[name];
  await page.goto('/check-in');
  for (let i = 0; i < (o.workouts ?? 0); i++) await page.getByRole('button', { name: 'One fewer' }).click();
  await page.getByText(o.nutrition ?? 'Yes', { exact: true }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('input[type=number]').first().fill(o.goal);
  await page.getByRole('button', { name: 'Continue' }).click();
  if (o.photo) {
    await page.locator('input[type=file]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
    await page.getByRole('button', { name: 'Add a lift' }).click();
    await page.getByLabel('Exercise').fill('Deadlift');
    await page.getByLabel('Weight in kg').fill('100');
    await page.getByLabel('Reps').fill('5');
  }
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Submit check-in' }).click();
  await expect(page.getByText('Provisional score')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /photo/i })).toHaveCount(0);
}
const score = (name: string) => people[name].page.locator('main .num.text-7xl').innerText().then((t) => t.split('/')[0].trim());

async function api(name: string, path: string, init: { method?: string; body?: unknown } = {}) {
  const login = await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', body: JSON.stringify({ email: email(name), password: PASSWORD }) })).json();
  const res = await fetch(`${API}/rest/v1/${path}`, { method: init.method ?? 'GET', headers: { Authorization: `Bearer ${login.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: init.body ? JSON.stringify(init.body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}

test('the owner registers and creates a private league', async ({ browser }) => {
  const page = await signUp(browser, 'Alex');
  await expect(page.getByRole('heading', { name: 'Welcome, Alex' })).toBeVisible();
  await page.getByRole('link', { name: 'Create a league' }).click();
  await page.getByLabel('League name').fill('Test Mates');
  await page.getByText('Approve new members').click();
  await page.getByRole('button', { name: 'Create league' }).click();
  await expect(page.getByText('Test Mates is ready')).toBeVisible();
  code = (await page.locator('.num.select-all').innerText()).trim();
  expect(code).toMatch(/^[A-Z0-9]{8}$/);
});

test('friends join by link and by code, and wait for approval', async ({ browser }) => {
  const bea = await signUp(browser, 'Bea', `/join/${code}`); // the invitation survives signing up
  await expect(bea.getByRole('heading', { name: 'Test Mates' })).toBeVisible();
  await bea.getByRole('button', { name: 'Ask to join' }).click();
  await expect(bea.locator('#main').getByText('Request sent')).toBeVisible();
  for (const name of ['Cal', 'Dee']) {
    const page = await signUp(browser, name);
    await page.goto('/leagues');
    await page.getByLabel('Join code').fill(code.toLowerCase());
    await page.getByRole('button', { name: 'Find league' }).click();
    await page.getByRole('button', { name: 'Ask to join' }).click();
    await expect(page.getByText('Request sent')).toBeVisible();
  }
  const alex = people.Alex.page;
  await alex.goto('/admin/members');
  for (let left = 3; left > 0; left--) {
    await expect(alex.getByRole('button', { name: 'Decline' })).toHaveCount(left);
    await alex.getByRole('button', { name: 'Approve', exact: true }).first().click();
  }
  await expect(alex.locator('#main').getByText('4 members')).toBeVisible();
  await alex.getByRole('listitem').filter({ hasText: 'Bea' }).getByRole('button', { name: 'Make admin' }).click();
  await alex.getByRole('dialog').getByRole('button', { name: 'Make admin' }).click();
  await expect(alex.locator('#main').getByText('Administrator, no goal set').or(alex.getByText('Administrator', { exact: true }))).toBeVisible();
});

test('the season is set up and every kind of goal can be entered', async () => {
  const alex = people.Alex.page;
  await alex.goto('/admin/season');
  await alex.getByRole('spinbutton', { name: 'Gameweeks' }).fill('3');
  await alex.getByLabel('Goal review period').selectOption('1');
  await alex.getByLabel('Late check-ins').selectOption('12');
  start = Date.parse(`${await alex.getByLabel('First day').inputValue()}T00:00:00Z`);
  await alex.getByRole('button', { name: 'Create season' }).click();
  await expect(alex.locator('#main').getByText('Ready to start?')).toBeVisible();

  const enter = async (name: string, category: string, type: string, fields: Record<string, string>) => {
    const { page } = people[name];
    await page.goto('/goals/edit');
    await page.getByText(category, { exact: true }).click();
    await page.getByText(type, { exact: true }).click();
    for (const [label, value] of Object.entries(fields)) await page.getByLabel(label).fill(value);
    await page.getByLabel('Your objective in your own words').fill(`${name} wants this`);
    await page.getByLabel('Workouts a week').fill('4');
    await page.getByLabel('Nutrition objective').fill('Cook at home five nights');
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(page.getByText(`${name} wants this`)).toBeVisible();
  };
  await enter('Alex', 'Cutting', 'A target weight', { 'Starting weight (kg)': '90', 'Target weight (kg)': '88.2' });
  await enter('Bea', 'Bulking', 'Strength or a measurement', { 'What you measure': 'Bench press', Unit: 'kg', 'Where you are now': '60', 'Where you want to be': '66' });
  await enter('Cal', 'Maintenance', 'A weight range', { 'Lowest (kg)': '74', 'Highest (kg)': '76' });
  await enter('Dee', 'Maintenance', 'A weekly count', { 'What you count': 'Kilometres run', 'Full points at': '20', 'Half points at': '10' });

  // An unsafe goal is refused by the database.
  await people.Alex.page.goto('/goals/edit');
  await people.Alex.page.getByLabel('Target weight (kg)').fill('70');
  await people.Alex.page.getByRole('button', { name: 'Save goal' }).click();
  await expect(people.Alex.page.getByRole('alert').filter({ hasText: /./ }).first()).toBeVisible();

  await alex.goto('/admin/season');
  await alex.getByRole('button', { name: 'Generate fixtures' }).click();
  await expect(alex.locator('#main').getByText('Fixtures generated', { exact: true })).toBeVisible();
  await alex.getByRole('button', { name: 'Start season' }).click();
  await alex.getByRole('dialog').getByRole('button', { name: 'Start season' }).click();
  await expect(alex.locator('#main').getByText('End early')).toBeVisible();
  await alex.goto('/fixtures');
  await expect(alex.getByRole('article')).toHaveCount(2);
});

test('check-ins score themselves and can be edited until the deadline', async () => {
  await clock(at(1, 3, 12));
  const alex = people.Alex.page;
  await alex.goto('/admin/cup');
  await alex.getByRole('button', { name: 'Draw the cup' }).click();
  await expect(alex.locator('#main').getByText('View bracket')).toBeVisible();

  await checkIn('Alex', { goal: '89.4' });
  expect(await score('Alex')).toBe('20');
  await checkIn('Bea', { goal: '62', photo: true });
  expect(await score('Bea')).toBe('20');
  await checkIn('Cal', { goal: '75', workouts: 2, nutrition: 'Mostly' });
  expect(await score('Cal')).toBe('16'); // 10 + 2 + 2 + 2
  const cal = people.Cal.page;
  await cal.getByRole('link', { name: 'Edit check-in' }).click();
  await cal.getByRole('button', { name: 'One more' }).click();
  for (let i = 0; i < 3; i++) await cal.getByRole('button', { name: 'Continue' }).click();
  await cal.getByRole('button', { name: 'Save changes' }).click();
  await expect(cal.locator('#main').getByText('Provisional score')).toBeVisible();
  await expect(cal.locator('main .num.text-7xl')).toContainText('17');

  await clock(at(1, 6, 23)); // two hours late
  await checkIn('Dee', { goal: '12' });
  expect(await score('Dee')).toBe('13'); // 5 + 4 + 4 + 0
});

test('private numbers stay private, in the app and through the API', async ({ browser }) => {
  const { page: cal } = people.Cal;
  const ids = Object.fromEntries((await api('Alex', 'profiles?select=id,username')).data.map((p: { id: string; username: string }) => [p.username, p.id]));
  await cal.goto(`/players/${ids.Alex}`);
  await expect(cal.getByRole('heading', { name: 'Alex' })).toBeVisible();
  await expect(cal.locator('#main').getByText('This player shares results, not training details.')).toBeVisible();
  expect((await api('Cal', `checkin_private?user_id=eq.${ids.Alex}`)).data).toEqual([]);
  const photos = (await api('Bea', 'checkin_photos?select=id')).data;
  expect(photos).toHaveLength(1);
  expect((await people.Bea.page.request.get(`/api/photo/${photos[0].id}`)).status()).toBe(200);
  expect((await cal.request.get(`/api/photo/${photos[0].id}`)).status()).toBe(404);

  // Nobody can write scores, even with a valid login.
  expect((await api('Alex', 'scores', { method: 'POST', body: { total: 20 } })).status).toBeGreaterThanOrEqual(400);

  // Someone outside the league sees nothing at all.
  const eve = await signUp(browser, 'Eve');
  for (const table of ['leagues', 'league_members', 'checkins', 'scores', 'goals', 'fixtures', 'invitations']) expect((await api('Eve', `${table}?select=id`)).data).toEqual([]);
  await eve.goto(`/players/${ids.Alex}`);
  await expect(eve.getByText('Alex')).toHaveCount(0);

  // Sharing is the player's choice.
  const bea = people.Bea.page;
  await bea.goto('/settings');
  await bea.getByLabel('Progress photos').selectOption('league');
  await bea.getByRole('button', { name: 'Save privacy' }).click();
  await toast(bea, /privacy/i);
  expect((await cal.request.get(`/api/photo/${photos[0].id}`)).status()).toBe(200);
});

test('administrators approve, nobody approves their own, and results appear', async () => {
  await clock(at(2, 0, 12));
  const alex = people.Alex.page, bea = people.Bea.page;
  await cal403();
  await alex.goto('/admin');
  await expect(alex.locator('#main').getByText('Another administrator reviews your own check-in.')).toBeVisible();
  await alex.getByRole('button', { name: /Approve all/ }).click();
  await expect(alex.locator('#main').getByText('Approved', { exact: true })).toHaveCount(3);
  await bea.goto('/admin');
  await bea.getByRole('button', { name: /Approve all/ }).click();
  await bea.goto('/league');
  await expect(bea.locator('#main').getByText('after gameweek 1 of 3')).toBeVisible();
  const row = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name });
  await expect(row(bea, 'Alex')).toContainText('20');
  await expect(row(bea, 'Cal')).toContainText('17');
  await expect(row(bea, 'Dee')).toContainText('13');

  // A correction by an administrator flows through to the table and is explained to the player.
  await alex.goto('/admin?gw=1');
  await alex.getByRole('article').filter({ hasText: 'Dee wants this' }).getByRole('button', { name: 'Correct' }).click();
  const dialog = alex.getByRole('dialog');
  await dialog.getByLabel('Submitted').selectOption('true');
  await dialog.getByLabel('Reason').fill('Phone had no signal');
  await dialog.getByRole('button', { name: 'Save correction' }).click();
  await expect(dialog).toBeHidden();
  await bea.reload();
  await expect(row(bea, 'Dee')).toContainText('15');
  await people.Dee.page.goto('/notifications');
  await expect(people.Dee.page.getByText(/Phone had no signal/)).toBeVisible();
  await alex.goto('/admin/log');
  await expect(alex.locator('#main').getByText(/Phone had no signal/)).toBeVisible();
});
async function cal403() {
  await people.Cal.page.goto('/admin');
  await expect(people.Cal.page.getByRole('heading', { name: 'Administration' })).toHaveCount(0);
}

test('goals lock after the review period and changes need approval', async () => {
  const cal = people.Cal.page;
  await cal.goto('/goals/edit');
  await cal.getByLabel('Highest (kg)').fill('77');
  await cal.getByLabel('Why are you changing it?').fill('Started creatine');
  await cal.getByRole('button', { name: 'Ask for approval' }).click();
  await expect(cal.locator('#main').getByText('A change is waiting for your administrator')).toBeVisible();
  const alex = people.Alex.page;
  await alex.goto('/admin/members');
  await expect(alex.locator('#main').getByText(/Started creatine/)).toBeVisible();
  await alex.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(alex.locator('#main').getByText('Goal changes to approve')).toHaveCount(0);
  await cal.goto('/goals');
  await expect(cal.locator('#main').getByText('74 kg to 77 kg')).toBeVisible();
});

test('the season plays out to a cup winner, champions and a permanent record', async () => {
  for (const week of [2, 3]) {
    await clock(at(week, 2, 12));
    await checkIn('Alex', { goal: String(90 - week * 0.6) });
    await checkIn('Bea', { goal: String(60 + week * 2), workouts: 1 });
    await checkIn('Cal', { goal: '75', nutrition: 'No' });
    if (week === 2) await checkIn('Dee', { goal: '21', workouts: 1, nutrition: 'Mostly' }); // and misses the last week
    await clock(at(week, 7, 10)); // past the late window
    for (const name of ['Alex', 'Bea']) {
      await people[name].page.goto('/admin');
      await people[name].page.getByRole('button', { name: /Approve all/ }).click();
      await expect(people[name].page.getByRole('button', { name: /Approve all/ })).toHaveCount(0);
    }
  }
  const alex = people.Alex.page;
  await alex.goto('/league/history');
  await alex.getByRole('link', { name: /Season 1/ }).first().click();
  await expect(alex.locator('#main').getByText('Season Champion')).toBeVisible();
  await expect(alex.locator('#main').getByText('Cup Winner')).toBeVisible();
  await expect(alex.locator('#main').getByText('60', { exact: true })).toBeVisible(); // Alex: three perfect weeks

  // A new season keeps the old one intact.
  await alex.goto('/admin/season');
  await alex.getByRole('button', { name: 'Create season' }).click();
  await expect(alex.locator('#main').getByText('Season 2 setup')).toBeVisible();
  await alex.goto('/league/history');
  await expect(alex.locator('#main').getByText('Season 1').first()).toBeVisible();
  for (const path of ['/home', '/stats', '/profile', '/league', '/fixtures', '/check-in']) expect((await alex.goto(path))!.status()).toBe(200);
});

test('accounts: picture, log out, password reset, erase and delete', async () => {
  const cal = people.Cal.page;
  await cal.goto('/settings');
  await cal.locator('input[type=file]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
  await expect(cal.getByText('Change picture')).toBeVisible();
  await expect(cal.locator('main img').first()).toBeVisible();
  await cal.getByRole('main').getByRole('button', { name: 'Log out' }).click();
  await cal.waitForURL('**/login');
  await cal.goto('/home');
  expect(cal.url()).toContain('/login');
  await cal.goto('/forgot-password');
  await cal.getByLabel('Email').fill(email('Cal'));
  await cal.getByRole('button').first().click();
  await expect(cal.getByText('a reset link is on its way')).toBeVisible();
  await cal.goto((await (await fetch(`${API}/local/last-link`)).json()).href);
  await cal.getByLabel('New password').fill('another-horse-7');
  await cal.getByLabel('Repeat it').or(cal.getByLabel(/again|repeat/i)).first().fill('another-horse-7');
  await cal.getByRole('button', { name: /password/i }).click();
  await cal.waitForURL('**/home');

  await cal.goto('/settings');
  await cal.getByRole('button', { name: 'Delete body data' }).click();
  await cal.getByRole('dialog').getByRole('button', { name: 'Delete data' }).click();
  await expect(cal.getByRole('dialog')).toBeHidden();
  await cal.getByRole('button', { name: 'Delete account' }).click();
  await cal.getByLabel('Type DELETE to confirm').fill('DELETE');
  await cal.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click();
  await expect(cal.getByText('Your account and personal data have been deleted.')).toBeVisible();
  const alex = people.Alex.page;
  await alex.goto('/league/history');
  await alex.getByRole('link', { name: /Season 1/ }).first().click();
  await expect(alex.locator('#main').getByText('Former player').first()).toBeVisible(); // results stay
});

test('the app installs and explains itself when offline', async () => {
  const { page, context } = people.Dee;
  await page.goto('/home');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  expect((await (await page.request.get('/manifest.webmanifest')).json()).icons.length).toBeGreaterThan(1);
  await page.reload();
  await context.setOffline(true);
  await page.goto('/league');
  await expect(page.getByRole('heading', { name: 'No connection' })).toBeVisible();
  await context.setOffline(false);
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'Dee' })).toBeVisible();
  expect((await page.goto('/nothing-here'))!.status()).toBe(404);
});

test('the demo league is private and can be removed without touching real leagues', async () => {
  const dee = people.Dee.page;
  await dee.goto('/leagues');
  await dee.getByRole('button', { name: 'Load demo league' }).click();
  await expect(dee.getByText('Fictional players, only visible to you.')).toBeVisible();
  expect((await api('Alex', 'leagues?select=name')).data).toHaveLength(1);
  await dee.goto('/leagues');
  await dee.getByRole('button', { name: 'Remove' }).click();
  await dee.getByRole('dialog').getByRole('button', { name: 'Remove demo' }).click();
  await expect(dee.getByRole('listitem').filter({ hasText: 'Test Mates' })).toBeVisible();
  await expect(dee.getByRole('button', { name: 'Load demo league' })).toBeVisible();
});
