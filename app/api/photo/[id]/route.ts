import { createClient, getUserId } from '@/lib/supabase/server';

// Progress photos follow the owner's privacy setting and are never cached.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !(await getUserId())) return new Response(null, { status: 404 });
  const db = await createClient();
  const { data: path } = await db.rpc('photo_path', { p_photo: id });
  if (!path) return new Response(null, { status: 404 });
  const file = await db.storage.from('progress-photos').download(path);
  if (file.error) return new Response(null, { status: 404 });
  return new Response(file.data, { headers: { 'Content-Type': file.data.type || 'image/jpeg', 'Cache-Control': 'private, no-store' } });
}
