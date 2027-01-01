import 'server-only';
import { revalidatePath } from 'next/cache';
import { createClient, getUserId } from '@/lib/supabase/server';

export const LEAGUE_COOKIE_OPTIONS = { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 31_536_000, secure: process.env.NODE_ENV === 'production' } as const;
export type ActionState = { ok?: string; error?: string; value?: unknown };

// Messages written for people are raised as P0001, or 42501 for refused permissions.
export function readable(error: { code?: string; message: string }) {
  if (error.code === 'P0001' || (error.code === '42501' && !/permission denied|row-level/.test(error.message))) return error.message;
  if (error.code === '23505') return 'That has already been done. Refresh the page to see it.';
  console.error('Database error', error.code, error.message);
  return 'Something went wrong. Please try again.';
}

export async function call(fn: string, args: Record<string, unknown>, ok: string): Promise<ActionState> {
  const db = await createClient();
  let { data, error } = await db.rpc(fn, args);
  // Two people at once: the database stopped one of them and changed nothing, so it is safe to ask again.
  if (error && ['40P01', '40001'].includes(error.code)) ({ data, error } = await db.rpc(fn, args));
  if (error) return { error: error.code !== 'P0001' && !(await getUserId()) ? 'You have been logged out. Log in again in another tab, then press the button again. What you typed is still here.' : readable(error) };
  if (data && typeof data === 'object' && 'error' in data) return { error: String(data.error) };
  revalidatePath('/', 'layout');
  return { ok, value: data };
}

export const text = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
export const number = (form: FormData, key: string) => {
  const raw = text(form, key);
  return raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
};
export const checked = (form: FormData, key: string) => form.get(key) === 'on';
