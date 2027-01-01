import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isConfigured, SUPABASE_KEY, SUPABASE_URL } from '@/lib/env';

const PUBLIC = ['/', '/login', '/register', '/forgot-password', '/auth/callback', '/offline.html', '/auth/signout'];

// Refreshes the session cookie and keeps signed-out visitors away from private pages.
// The database enforces access on its own; this only decides which page to show.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (!isConfigured) return NextResponse.next();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items, headers) => {
        for (const { name, value } of items) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of items) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims.sub);

  const redirect = (to: string) => {
    const r = NextResponse.redirect(new URL(to, request.url));
    for (const c of response.cookies.getAll()) r.cookies.set(c);
    return r;
  };
  // A form sent after the session ended goes through, so its page can explain. The database refuses the action itself.
  if (!signedIn && request.headers.has('next-action')) return response;
  if (!signedIn && !PUBLIC.includes(pathname)) return redirect(`/login?next=${encodeURIComponent(pathname + search)}`);
  if (signedIn && ['/', '/login', '/register'].includes(pathname)) return redirect('/home');
  return response;
}

export const config = {
  matcher: ['/((?!_next/|api/|icons/|sw.js|manifest.webmanifest|icon.svg|favicon.ico|robots.txt).*)'],
};
