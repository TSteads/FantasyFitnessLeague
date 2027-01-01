import type { Metadata } from 'next';
import { PasswordField } from '@/components/account-fields';
import { ActionForm, Submit } from '@/components/forms';
import { setPassword } from '@/lib/actions/auth';

export const metadata: Metadata = { title: 'Choose a new password' };

export default function Reset() {
  return (
    <>
      <h1 className="text-4xl">Choose a new password</h1>
      <ActionForm action={setPassword} className="mt-6 grid gap-4">
        <PasswordField label="New password" fresh />
        <PasswordField label="Repeat the password" name="confirm" fresh />
        <Submit>Save password</Submit>
      </ActionForm>
    </>
  );
}
