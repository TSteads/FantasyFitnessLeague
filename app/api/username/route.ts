import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Live availability for the username box. The database decides again when the form is sent.
export async function GET(request: NextRequest) {
  const db = await createClient();
  const { data, error } = await db.rpc('username_status', { p_username: (request.nextUrl.searchParams.get('name') ?? '').slice(0, 40) });
  return NextResponse.json({ status: error ? null : data }, { headers: { 'Cache-Control': 'no-store' } });
}
