import type { Metadata } from 'next';
import { ActionForm, Field, Submit } from '@/components/forms';
import { setPassword } from '@/lib/actions/auth';

export const metadata: Metadata = { title: 'Choose a new password' };

export default function Reset() {
  return (
    <>
      <h1 className="text-4xl">Choose a new password</h1>
      <ActionForm action={setPassword} className="mt-6 grid gap-4">
        <Field label="New password" hint="At least 8 characters."><input className="field" type="password" name="password" autoComplete="new-password" required minLength={8} /></Field>
        <Field label="Repeat the password"><input className="field" type="password" name="confirm" autoComplete="new-password" required minLength={8} /></Field>
        <Submit>Save password</Submit>
      </ActionForm>
    </>
  );
}
