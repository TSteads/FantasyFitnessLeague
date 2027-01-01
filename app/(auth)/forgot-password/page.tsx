import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, Field, Submit } from '@/components/forms';
import { requestReset } from '@/lib/actions/auth';

export const metadata: Metadata = { title: 'Reset your password' };

export default function Forgot() {
  return (
    <>
      <h1 className="text-4xl">Reset your password</h1>
      <p className="mt-3 text-soft">We will email you a link to choose a new one. Open it in this browser.</p>
      <ActionForm action={requestReset} quiet className="mt-6 grid gap-4">
        <Field label="Email"><input className="field" type="email" name="email" autoComplete="email" required /></Field>
        <Submit>Send reset link</Submit>
      </ActionForm>
      <p className="mt-6"><Link className="link text-mute" href="/login">Back to log in</Link></p>
    </>
  );
}
