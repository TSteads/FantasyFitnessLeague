'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { safePath } from '@/lib/paths';
import { type ActionState, text } from './run';

async function origin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  const h = await headers();
  return `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('x-forwarded-host') ?? h.get('host')}`;
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'That email and password do not match.',
  email_not_confirmed: 'Confirm your email first. Check your inbox for the link.',
  user_already_exists: 'There is already an account with that email. Log in instead.',
  weak_password: 'Choose a stronger password.',
  same_password: 'Choose a password you have not used before.',
  over_email_send_rate_limit: 'Too many emails were sent. Try again in a while.',
  over_request_rate_limit: 'Too many attempts. Try again in a few minutes.',
  email_address_invalid: 'Enter a valid email address.',
  signup_disabled: 'New accounts are switched off at the moment.',
};
const USERNAME: Record<string, string> = {
  taken: 'That username is taken. Choose another.', reserved: 'That username is reserved. Choose another.', invalid: 'Usernames use 3 to 20 letters, numbers or underscores.',
};
const message = (e: { code?: string }) => MESSAGES[e.code ?? ''] ?? 'Something went wrong. Please try again.';

export async function login(_: ActionState, form: FormData): Promise<ActionState> {
  const db = await createClient();
  const { error } = await db.auth.signInWithPassword({ email: text(form, 'email'), password: String(form.get('password') ?? '') });
  if (error) return { error: message(error) };
  redirect(safePath(text(form, 'next')));
}

export async function register(_: ActionState, form: FormData): Promise<ActionState> {
  const username = text(form, 'username');
  const password = String(form.get('password') ?? '');
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return { error: 'Usernames use 3 to 20 letters, numbers or underscores.' };
  if (password.length < 8) return { error: 'Use a password of at least 8 characters.' };
  const next = safePath(text(form, 'next'));
  const db = await createClient();
  const taken = async () => USERNAME[String((await db.rpc('username_status', { p_username: username })).data)];
  const clash = await taken();
  if (clash) return { error: clash };
  const { data, error } = await db.auth.signUp({
    email: text(form, 'email'), password,
    options: { data: { username, display_name: text(form, 'display_name') || username }, emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  // The database refuses the whole sign-up if somebody took the name in the meantime, so ask it again why.
  if (error) return { error: ((error.status ?? 0) >= 500 && (await taken())) || message(error) };
  if (!data.session) return { ok: 'Check your email for a link to confirm your account.' };
  redirect(`/welcome?next=${encodeURIComponent(next)}`);
}

export async function logout() {
  const db = await createClient();
  await db.auth.signOut({ scope: 'local' });
  redirect('/login');
}

export async function requestReset(_: ActionState, form: FormData): Promise<ActionState> {
  const db = await createClient();
  const { error } = await db.auth.resetPasswordForEmail(text(form, 'email'), { redirectTo: `${await origin()}/auth/callback?next=/reset-password` });
  if (error?.code?.startsWith('over_')) return { error: message(error) };
  // The same answer either way, so nobody can test which emails have accounts.
  return { ok: 'If that email has an account, a reset link is on its way.' };
}

export async function setPassword(_: ActionState, form: FormData): Promise<ActionState> {
  const password = String(form.get('password') ?? '');
  if (password.length < 8) return { error: 'Use a password of at least 8 characters.' };
  if (password !== String(form.get('confirm') ?? '')) return { error: 'The two passwords do not match.' };
  const db = await createClient();
  const { error } = await db.auth.updateUser({ password });
  if (error) return { error: message(error) };
  if (form.get('stay')) return { ok: 'Password changed' };
  redirect('/home');
}
