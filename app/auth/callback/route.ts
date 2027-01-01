import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { safePath } from '@/lib/paths';
import { createClient } from '@/lib/supabase/server';

// Where email links land: confirms the account or reset request, then continues into the app.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get('code');
  const token = params.get('token_hash');
  const db = await createClient();
  const { error } = code
    ? await db.auth.exchangeCodeForSession(code)
    : token
      ? await db.auth.verifyOtp({ type: (params.get('type') ?? 'email') as EmailOtpType, token_hash: token })
      : { error: new Error('missing code') };
  return NextResponse.redirect(new URL(error ? '/login?error=link' : safePath(params.get('next')), request.url));
}
