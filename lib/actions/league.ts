'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { LEAGUE_COOKIE, VIEW_AS_COOKIE } from '@/lib/data';
import { type ActionState, call, checked, number, text } from './run';

const COOKIE = { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 31_536_000, secure: process.env.NODE_ENV === 'production' } as const;
const choose = async (id: string) => void (await cookies()).set(LEAGUE_COOKIE, id, COOKIE);

export async function switchLeague(form: FormData) {
  await choose(text(form, 'league'));
  revalidatePath('/', 'layout');
  redirect('/home');
}
export async function viewAs(form: FormData) {
  (await cookies()).set(VIEW_AS_COOKIE, text(form, 'player'), COOKIE);
  revalidatePath('/', 'layout');
}

export async function createLeague(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await call('create_league', {
    p_name: text(form, 'name'), p_description: text(form, 'description'), p_timezone: text(form, 'timezone'),
    p_requires_approval: checked(form, 'requires_approval'), p_auto_approve: checked(form, 'auto_approve'),
  }, 'League created');
  if (r.error) return r;
  await choose(String(r.value));
  redirect('/admin/members?welcome=1');
}
export async function joinLeague(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await call('join_league', { p_code: text(form, 'code') }, 'Joined');
  if (r.error) return r;
  const v = r.value as { league_id: string; status: string };
  if (v.status === 'pending') redirect('/leagues?requested=1');
  await choose(v.league_id);
  redirect('/home');
}
export async function openInvite(_: ActionState, form: FormData): Promise<ActionState> {
  const code = text(form, 'code').split('/').pop()!.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (code.length !== 8) return { error: 'Join codes have 8 characters.' };
  redirect(`/join/${code}`);
}
export async function leaveLeague(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await call('leave_league', { p_league: text(form, 'league') }, 'You left the league');
  if (r.error) return r;
  (await cookies()).delete(LEAGUE_COOKIE);
  redirect('/leagues');
}
export async function loadDemo(): Promise<ActionState> {
  const r = await call('load_demo', {}, 'Demo league ready');
  if (r.error) return r;
  await choose(String(r.value));
  redirect('/home');
}
export async function removeDemo(): Promise<ActionState> {
  const r = await call('remove_demo', {}, 'Demo league removed');
  if (r.error) return r;
  (await cookies()).delete(LEAGUE_COOKIE);
  redirect('/leagues');
}

export const updateLeague = async (_: ActionState, f: FormData) => call('update_league', {
  p_league: text(f, 'league'), p_name: text(f, 'name'), p_description: text(f, 'description'), p_timezone: text(f, 'timezone'),
  p_requires_approval: checked(f, 'requires_approval'), p_auto_approve: checked(f, 'auto_approve'),
}, 'League settings saved');
export const archiveLeague = async (_: ActionState, f: FormData) => call('archive_league', { p_league: text(f, 'league'), p_archived: text(f, 'archived') === 'true' }, 'Done');
export const createInvitation = async (_: ActionState, f: FormData) => call('create_invitation', { p_league: text(f, 'league'), p_max_uses: number(f, 'max_uses'), p_expires_days: number(f, 'expires_days') }, 'New invitation created');
export const revokeInvitation = async (_: ActionState, f: FormData) => call('revoke_invitation', { p_invitation: text(f, 'id') }, 'Invitation revoked');
export const decideMembership = async (_: ActionState, f: FormData) => call('decide_membership', { p_member: text(f, 'id'), p_accept: text(f, 'accept') === 'true' }, text(f, 'accept') === 'true' ? 'Member approved' : 'Request declined');
export const removeMember = async (_: ActionState, f: FormData) => call('remove_member', { p_member: text(f, 'id') }, 'Player removed');
export const setRole = async (_: ActionState, f: FormData) => call('set_member_role', { p_member: text(f, 'id'), p_role: text(f, 'role') }, 'Role changed');
export const transferOwnership = async (_: ActionState, f: FormData) => call('transfer_ownership', { p_member: text(f, 'id') }, 'Ownership transferred');
