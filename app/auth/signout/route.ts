import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Only reached when a session points at an account that no longer exists.
export async function GET(request: NextRequest) {
  const db = await createClient();
  await db.auth.signOut({ scope: 'local' });
  return NextResponse.redirect(new URL('/login', request.url));
}
