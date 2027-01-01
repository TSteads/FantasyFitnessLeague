import type { Metadata } from 'next';
import Link from 'next/link';
import { PasswordField } from '@/components/account-fields';
import { ActionForm, Field, Submit } from '@/components/forms';
import { ClearDrafts } from '@/components/live';
import { login } from '@/lib/actions/auth';
import { safePath } from '@/lib/paths';

export const metadata: Metadata = { title: 'Log in' };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const to = safePath(next);
  return (
    <>
      <ClearDrafts />
      <h1 className="text-4xl">Log in</h1>
      {to.startsWith('/join/') && <p className="mt-3 text-soft">Log in to accept your league invitation.</p>}
      {error && <p role="alert" className="mt-4 rounded-lg border border-down/40 bg-down/10 px-3 py-2.5">That link has expired or was already used. Request a new one.</p>}
      <ActionForm action={login} hidden={{ next: to }} className="mt-6 grid gap-4">
        <Field label="Email"><input className="field" type="email" name="email" autoComplete="email" required /></Field>
        <PasswordField />
        <Submit>Log in</Submit>
      </ActionForm>
      <p className="mt-6 flex flex-wrap justify-between gap-2 text-mute">
        <Link className="link" href={`/register?next=${encodeURIComponent(to)}`}>Create an account</Link>
        <Link className="link" href="/forgot-password">Forgotten your password?</Link>
      </p>
    </>
  );
}
