// Opens every page on nine screen sizes, from a small phone to an ultrawide monitor, and reports anything that does not fit:
// sideways scrolling, controls off the screen, cut-off buttons, tiny touch targets and dialogs taller than the screen.
// On the laptop size it also runs the axe accessibility checks (WCAG 2.2 AA).
// Usage: node dev/sweep.mjs [folder] [sizes, such as small,tablet]   (the app and dev/supabase.mjs must be running)
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const axeSource = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const out = process.argv[2] ?? 'test-results/sweep';
const only = process.argv[3]?.split(',');
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const SIZES = { small: [320, 568, 1], phone: [375, 812, 1], large: [430, 932, 1], sideways: [844, 390, 1], tablet: [768, 1024, 1], landscape: [1024, 768, 1], laptop: [1366, 768], desktop: [1920, 1080], ultrawide: [3440, 1440] };
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
const start = await browser.newContext({ baseURL: base, viewport: { width: 1280, height: 900 } });
const page = await start.newPage();
const name = `sweep_${Date.now() % 1e8}`;
await page.goto('/register');
await page.getByLabel('Username').fill(name);
await page.getByLabel('Email').fill(`${name}@example.test`);
await page.locator('input[name=password]').fill('sweep-password-1');
await page.getByRole('button', { name: 'Create account' }).click();
await page.getByRole('link', { name: 'Continue' }).click();
await page.getByRole('button', { name: 'Load demo league' }).click();
await page.getByText('League activity').waitFor();
const link = async (path, pattern) => { await page.goto(path); return page.locator(`a[href^="${pattern}"]`).first().getAttribute('href'); };
const signedIn = ['/home', '/league', '/league?table=h2h', '/league/awards', '/league/cup', '/league/history', '/league/members', '/fixtures', '/check-in', '/check-in/history', '/stats', '/profile', await link('/league', '/players/'), await link('/league/history', '/seasons/'), '/goals', '/notifications', '/settings', '/leagues', '/leagues/new', '/admin', '/admin/members', '/admin/season', '/admin/scoring', '/admin/cup', '/admin/settings', '/admin/log', '/welcome'];
const state = await start.storageState();
let problems = 0, seen = 0;

function inspect(touch) {
  const width = document.documentElement.clientWidth, found = [];
  const name = (el) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || el.name || '').trim().slice(0, 30)}"`;
  const scroller = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) return true; return false; };
  if (document.documentElement.scrollWidth > width) found.push(`${document.documentElement.scrollWidth - width}px wider than the screen`);
  for (const el of document.querySelectorAll('a, button, input:not([type=hidden]), select, textarea, summary')) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!r.width || s.visibility === 'hidden' || r.width <= 1 || el.closest('.sr-only') || r.bottom < 0) continue;
    if ((r.right > width + 1 || r.left < -1) && !scroller(el)) found.push(`${name(el)} is off the screen`);
    if (el.matches('.btn') && el.scrollWidth > el.clientWidth + 1) found.push(`${name(el)} is cut off`);
    if (touch && el.matches('button, .btn, select') && (r.height < 32 || r.width < 28)) found.push(`${name(el)} is only ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  // Numbers and column headings must stay on one line.
  for (const el of document.querySelectorAll('table .num, td.num, td.tabular-nums, th button, th abbr')) {
    const range = document.createRange(); range.selectNodeContents(el);
    const parts = [...range.getClientRects()].filter((r) => r.width > 1);
    if (parts.some((r) => parts.some((q) => q.top >= r.bottom - 2))) found.push(`${name(el)} is broken over two lines`);
  }
  return [...new Set(found)];
}
async function sweep([size, [width, height, touch]]) {
  const options = { baseURL: base, viewport: { width, height }, ...(touch && { isMobile: true, hasTouch: true }), reducedMotion: 'reduce' };
  const [inside, outside] = [await browser.newContext({ ...options, storageState: state }), await browser.newContext(options)];
  const queue = [...signedIn.map((path) => [inside, path]), ...['/', '/login', '/register', '/forgot-password'].map((path) => [outside, path])];
  await Promise.all([0, 1].map(async () => {
    for (let job; (job = queue.shift());) {
      const [context, path] = job, p = await context.newPage();
      const report = (text) => { problems++; console.log(`${size} ${path}: ${text}`); };
      p.on('console', (m) => m.type() === 'error' && report(m.text().slice(0, 200)));
      p.on('pageerror', (e) => report(e.message.slice(0, 200)));
      const res = await p.goto(path, { waitUntil: 'load' });
      if (res.status() >= 400) report(`status ${res.status()}`);
      await p.waitForFunction(() => !document.querySelector('.skeleton') && [...document.querySelectorAll('.recharts-responsive-container')].every((c) => Math.abs((c.querySelector('svg')?.getBoundingClientRect().width ?? 0) - c.clientWidth) < 2));
      for (const f of await p.evaluate(inspect, touch)) report(f);
      if (size === 'laptop') {
        await p.evaluate(axeSource);
        for (const v of await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map((x) => `${x.id} ×${x.nodes.length}, ${x.nodes[0].html.slice(0, 110)}`))) report(v);
      }
      await p.screenshot({ path: `${out}/${size}${path.replace(/[/?=]/g, '_').slice(0, 24)}.png`, fullPage: height > 400 });
      // Every dialog has to fit, or scroll inside itself.
      const openers = p.locator('#main button:has(+ dialog)');
      for (let i = 0, n = Math.min(await openers.count(), 4); i < n; i++) {
        await openers.nth(i).click();
        const d = p.locator('dialog[open]');
        const fits = await d.evaluate(async (el) => { await Promise.all(el.getAnimations().map((a) => a.finished)); const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && el.scrollWidth <= el.clientWidth; });
        if (!fits) report(`dialog ${i + 1} does not fit`);
        if (i === 0 && ['/admin', '/settings'].includes(path)) await p.screenshot({ path: `${out}/${size}_dialog${path.replaceAll('/', '_')}.png` });
        await p.keyboard.press('Escape');
        await d.waitFor({ state: 'hidden' });
      }
      seen++; await p.close();
    }
  }));
}
await Promise.all(Object.entries(SIZES).filter(([s]) => !only || only.includes(s)).map(sweep));
await browser.close();
console.log(problems ? `${problems} problems on ${seen} page views` : `All ${seen} page views fit`);
process.exit(problems ? 1 : 0);
