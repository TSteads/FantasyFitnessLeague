import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, Field, Submit } from '@/components/forms';
import { register } from '@/lib/actions/auth';
import { safePath } from '@/lib/paths';

export const metadata: Metadata = { title: 'Create an account' };

export default async function Register({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const to = safePath((await searchParams).next);
  return (
    <>
      <h1 className="text-4xl">Create an account</h1>
      {to.startsWith('/join/') && <p className="mt-3 text-soft">You will go straight to your league invitation afterwards.</p>}
      <ActionForm action={register} quiet hidden={{ next: to }} className="mt-6 grid gap-4">
        <Field label="Username" hint="3 to 20 letters, numbers or underscores. Your league sees this."><input className="field" name="username" autoComplete="username" required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" autoCapitalize="none" spellCheck={false} /></Field>
        <Field label="Display name" hint="Optional. Shown on tables and fixtures."><input className="field" name="display_name" autoComplete="name" maxLength={40} /></Field>
        <Field label="Email"><input className="field" type="email" name="email" autoComplete="email" required /></Field>
        <Field label="Password" hint="At least 8 characters."><input className="field" type="password" name="password" autoComplete="new-password" required minLength={8} /></Field>
        <Submit>Create account</Submit>
      </ActionForm>
      <p className="mt-6 text-mute">Already playing? <Link className="link" href={`/login?next=${encodeURIComponent(to)}`}>Log in</Link></p>
    </>
  );
}
