// Opens every page of the demo league on desktop and phone sizes, saves screenshots, and reports errors and sideways overflow.
// Usage: node dev/tour.mjs <output folder>   (the app and dev/supabase.mjs must be running)
import { chromium } from '@playwright/test';

const out = process.argv[2] ?? 'test-results/tour';
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
const context = await browser.newContext({ baseURL: base, viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const name = `tour_${Date.now() % 1e8}`;
await page.goto('/register');
await page.getByLabel('Username').fill(name);
await page.getByLabel('Email').fill(`${name}@example.test`);
await page.getByLabel('Password').fill('tour-password-1');
await page.getByRole('button', { name: 'Create account' }).click();
await page.getByRole('button', { name: 'Load demo league' }).click();
await page.getByText('League activity').waitFor();

const links = async (path, pattern) => { await page.goto(path); return page.locator(`a[href^="${pattern}"]`).first().getAttribute('href'); };
const player = await links('/league', '/players/');
const season = await links('/league/history', '/seasons/');
const paths = ['/home', '/league', '/league?table=h2h', '/league/awards', '/league/cup', '/league/history', '/league/members', '/fixtures', '/check-in', '/check-in/history', '/stats', '/profile', player, season, '/goals', '/goals/edit', '/notifications', '/settings', '/leagues', '/leagues/new', '/admin', '/admin/members', '/admin/season', '/admin/scoring', '/admin/cup', '/admin/settings', '/admin/log'];

let problems = 0;
async function visit([device, options, signedIn]) {
  const ctx = await browser.newContext({ baseURL: base, ...(signedIn && { storageState: await context.storageState() }), ...options });
  const queue = signedIn ? [...paths] : ['/', '/login', '/register', '/forgot-password'];
  await Promise.all(Array.from({ length: 4 }, async () => {
    const p = await ctx.newPage();
    let current = '';
    const report = (text) => { problems++; console.log(`${device} ${current}: ${text}`); };
    p.on('console', (m) => m.type() === 'error' && report(m.text().slice(0, 300)));
    p.on('pageerror', (e) => report(e.message.slice(0, 300)));
    while ((current = queue.shift())) {
      const res = await p.goto(current, { waitUntil: 'networkidle' });
      if (res.status() >= 400) report(`status ${res.status()}`);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth) - options.viewport.width;
      if (wide > 0) report(`${wide}px wider than the screen`);
      await p.screenshot({ path: `${out}/${device}${current.replace(/[/?=]/g, '_').slice(0, 24)}.png`, fullPage: true });
    }
  }));
}
const desktop = { viewport: { width: 1280, height: 900 } };
const phone = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
await Promise.all([true, false].flatMap((signedIn) => [['desktop', desktop, signedIn], ['phone', phone, signedIn]]).map(visit));
await browser.close();
console.log(problems ? `${problems} problems` : `All ${paths.length + 4} pages fine on both sizes`);
process.exit(problems ? 1 : 0);
