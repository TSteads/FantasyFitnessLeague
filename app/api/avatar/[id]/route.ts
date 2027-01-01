import { createClient, getUserId } from '@/lib/supabase/server';

// Profile pictures are private to people who share a league. Storage policies make that decision.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !(await getUserId())) return new Response(null, { status: 404 });
  const db = await createClient();
  const { data } = await db.from('profiles').select('avatar_path').eq('id', id).maybeSingle();
  if (!data?.avatar_path) return new Response(null, { status: 404 });
  const file = await db.storage.from('avatars').download(data.avatar_path);
  if (file.error) return new Response(null, { status: 404 });
  return new Response(file.data, { headers: { 'Content-Type': file.data.type || 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
}
