import 'server-only';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

export type ActionState = { ok?: string; error?: string; value?: unknown };

// Messages written for people are raised as P0001, or 42501 for refused permissions.
export function readable(error: { code?: string; message: string }) {
  if (error.code === 'P0001' || (error.code === '42501' && !/permission denied|row-level/.test(error.message))) return error.message;
  console.error('Database error', error.code, error.message);
  return 'Something went wrong. Please try again.';
}

export async function call(fn: string, args: Record<string, unknown>, ok: string): Promise<ActionState> {
  const db = await createClient();
  const { data, error } = await db.rpc(fn, args);
  if (error) return { error: readable(error) };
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
