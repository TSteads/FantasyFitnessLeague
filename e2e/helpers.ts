import { type Browser, type BrowserContext, expect, type Page } from '@playwright/test';

// Shared by the browser tests: real accounts, each in its own browser session, plus direct calls to the API as any of them.
export const API = process.env.E2E_API!;
export const PASSWORD = 'correct-horse-9';
export const people: Record<string, { page: Page; context: BrowserContext; errors: string[] }> = {};
export const email = (name: string) => `${name.toLowerCase()}@example.test`;
export const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAA8CAIAAACb22+3AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAWklEQVRYhe3YwQkAIBADQXtKcekpVVqGPgb8C6IOtyfrk3VsPEcdl6ue03wg8WUWEsNisTgsBovF4rAYLJoWazCfFBHxpXLTBLZIihVRg8VicVgMFovF/cfiBbiXdDXElTggAAAAAElFTkSuQmCC', 'base64');

export const setClock = (now: Date | null) => fetch(`${API}/local/now`, { method: 'POST', body: JSON.stringify({ now: now?.toISOString() }) });
export const reset = () => fetch(`${API}/local/reset`, { method: 'POST' });
export const alertText = (page: Page, text: string | RegExp) => expect(page.locator('#main, main').getByRole('alert').filter({ hasText: text }).first()).toBeVisible();

export async function fillSignUp(page: Page, username: string, o: { email?: string; password?: string } = {}) {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(o.email ?? email(username));
  await page.locator('input[name=password]').fill(o.password ?? PASSWORD);
}
export async function newPerson(browser: Browser, name: string, options: Parameters<Browser['newContext']>[0] = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  people[name] = { page, context, errors };
  return page;
}
export async function signUp(browser: Browser, name: string, path = '/register') {
  const page = await newPerson(browser, name);
  await page.goto(path);
  if (!page.url().includes('/register')) await page.getByRole('link', { name: 'Create an account' }).click();
  await fillSignUp(page, name);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/register'));
  if (page.url().includes('/welcome')) {
    await page.getByRole('link', { name: 'Continue' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/welcome'));
  }
  return page;
}

const tokens: Record<string, string> = {};
export async function api(name: string, path: string, init: { method?: string; body?: unknown } = {}) {
  tokens[name] ??= (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', body: JSON.stringify({ email: email(name), password: PASSWORD }) })).json()).access_token;
  const res = await fetch(`${API}/rest/v1/${path}`, { method: init.method ?? 'GET', headers: { Authorization: `Bearer ${tokens[name]}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: init.body ? JSON.stringify(init.body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}
export async function rpc(name: string, fn: string, body: Record<string, unknown> = {}) {
  const r = await api(name, `rpc/${fn}`, { method: 'POST', body });
  if (r.status >= 400) throw new Error(`${fn}: ${r.data?.message}`);
  return r.data;
}
