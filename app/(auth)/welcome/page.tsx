import { KeyRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CopyButton } from '@/components/forms';
import { one } from '@/lib/data';
import { safePath } from '@/lib/paths';
import { createClient, getUserId } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Keep your details safe' };

// Shown once, straight after signing up.
export default async function Welcome({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const to = safePath((await searchParams).next);
  const userId = await getUserId();
  if (!userId) redirect('/login');
  const db = await createClient();
  const [me, { data }] = await Promise.all([one<{ username: string }>(db.from('profiles').select('username').eq('id', userId).maybeSingle()), db.auth.getClaims()]);
  const email = String(data?.claims.email ?? '');
  return (
    <>
      <h1 className="text-4xl">You’re in, {me?.username}</h1>
      <p className="mt-3 text-soft">Before you start, take a moment to save how you log in.</p>
      <dl className="card mt-6 divide-y divide-line">
        {[['Username', me?.username ?? '', 'Yours alone. It is how friends recognise you.'], ['Log in with', email, 'Your email address, not your username.']].map(([k, v, hint]) => (
          <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3.5"><dt className="text-sm text-mute">{k}</dt><dd className="col-start-1 text-lg font-semibold leading-tight">{v}</dd><dd className="col-start-1 text-sm text-mute">{hint}</dd><dd className="col-start-2 row-span-3 row-start-1"><CopyButton value={v} /></dd></div>
        ))}
      </dl>
      <div className="mt-4 flex gap-3 rounded-card border border-lime/30 bg-lime/5 p-4">
        <KeyRound className="mt-0.5 size-5 shrink-0 text-lime" aria-hidden />
        <p className="text-soft"><strong className="text-ink">Save your password in a password manager</strong>, such as the one built into your browser or phone. Don’t keep it in notes, messages or screenshots, and never share it. Nobody from your league will ever need it.</p>
      </div>
      <Link href={to} className="btn btn-primary mt-6 w-full">Continue</Link>
    </>
  );
}
