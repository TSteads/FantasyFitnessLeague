'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { LEAGUE_COOKIE, one, rows } from '@/lib/data';
import { safePath } from '@/lib/paths';
import { createClient, getUserId } from '@/lib/supabase/server';
import { type ActionState, call, LEAGUE_COOKIE_OPTIONS, text } from './run';

export const submitCheckin = async (gameweek: string, payload: Record<string, unknown>) => call('submit_checkin', { p_gameweek: gameweek, p_payload: payload }, 'Check-in submitted');
export const requestReopen = async (_: ActionState, f: FormData) => call('request_reopen', { p_checkin: text(f, 'id'), p_reason: text(f, 'reason') }, 'Request sent to your administrator');
export const addPhoto = async (checkin: string, path: string) => call('add_photo', { p_checkin: checkin, p_path: path }, 'Photo added');

export async function deletePhoto(_: ActionState, f: FormData): Promise<ActionState> {
  const db = await createClient();
  const [photo] = await rows<{ path: string }>(db.from('checkin_photos').select('path').eq('id', text(f, 'id')));
  if (!photo) return { error: 'Photo not found.' };
  const { error } = await db.storage.from('progress-photos').remove([photo.path]);
  if (error) return { error: 'The photo could not be deleted. Please try again.' };
  return call('delete_photo', { p_photo: text(f, 'id') }, 'Photo deleted');
}

export const updateProfile = async (_: ActionState, f: FormData) => call('update_profile', { p_username: text(f, 'username'), p_display_name: text(f, 'display_name'), p_bio: text(f, 'bio') }, 'Profile saved');
export async function setAvatar(path: string | null): Promise<ActionState> {
  const db = await createClient();
  const userId = await getUserId();
  const [old] = await rows<{ avatar_path: string | null }>(db.from('profiles').select('avatar_path').eq('id', userId ?? ''));
  const r = await call('set_avatar', { p_path: path }, path ? 'Picture updated' : 'Picture removed');
  if (!r.error && old?.avatar_path && old.avatar_path !== path) await db.storage.from('avatars').remove([old.avatar_path]);
  return r;
}
export const updatePrivacy = async (_: ActionState, f: FormData) => call('update_privacy', { p_weight: text(f, 'weight'), p_measurements: text(f, 'measurements'), p_photos: text(f, 'photos'), p_stats: text(f, 'stats') }, 'Privacy settings saved');
export const markRead = async () => call('mark_notifications_read', {}, 'All caught up');

// Marks it read, switches to the league it is about and goes there.
export async function openNotification(f: FormData) {
  const db = await createClient();
  const userId = await getUserId();
  const n = await one<{ id: number; league_id: string | null; href: string }>(db.from('notifications').select('id, league_id, href').eq('id', text(f, 'id')).maybeSingle());
  if (!n) redirect('/notifications');
  const [member] = n.league_id ? await rows(db.from('league_members').select('id').eq('league_id', n.league_id).eq('user_id', userId ?? '').eq('status', 'active')) : [];
  await db.rpc('read_notification', { p_id: n.id });
  if (member) (await cookies()).set(LEAGUE_COOKIE, n.league_id!, LEAGUE_COOKIE_OPTIONS);
  revalidatePath('/', 'layout');
  redirect(member || !n.league_id ? safePath(n.href) : '/leagues');
}

async function deleteFiles(includeAvatar: boolean) {
  const db = await createClient();
  const userId = await getUserId();
  const photos = await rows<{ path: string }>(db.from('checkin_photos').select('path').eq('user_id', userId ?? ''));
  if (photos.length && (await db.storage.from('progress-photos').remove(photos.map((p) => p.path))).error) return false;
  if (includeAvatar) {
    const [me] = await rows<{ avatar_path: string | null }>(db.from('profiles').select('avatar_path').eq('id', userId ?? ''));
    if (me?.avatar_path && (await db.storage.from('avatars').remove([me.avatar_path])).error) return false;
  }
  return true;
}
export async function eraseBodyData(): Promise<ActionState> {
  if (!(await deleteFiles(false))) return { error: 'Your photos could not be deleted. Nothing else was changed. Please try again.' };
  return call('erase_body_data', {}, 'Your weights, measurements, notes and photos are deleted');
}
export async function deleteAccount(_: ActionState, f: FormData): Promise<ActionState> {
  if (text(f, 'confirm') !== 'DELETE') return { error: 'Type DELETE to confirm.' };
  // Check this before touching any files: the database would refuse the deletion afterwards.
  const db = await createClient();
  const userId = (await getUserId()) ?? '';
  const owned = await rows<{ id: string }>(db.from('leagues').select('id').eq('owner_id', userId).eq('is_demo', false));
  const others = owned.length ? await rows(db.from('league_members').select('id').in('league_id', owned.map((l) => l.id)).eq('status', 'active').neq('user_id', userId)) : [];
  if (others.length) return { error: 'You own a league with other members. Transfer ownership first.' };
  if (!(await deleteFiles(true))) return { error: 'Your photos could not be deleted. Please try again.' };
  const r = await call('delete_my_account', {}, 'Account deleted');
  if (r.error) return r;
  await db.auth.signOut({ scope: 'local' });
  redirect('/?deleted=1');
}
