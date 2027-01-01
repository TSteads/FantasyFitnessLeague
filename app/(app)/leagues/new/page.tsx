import type { Metadata } from 'next';
import { ActionForm, Field, Submit, Toggle } from '@/components/forms';
import { Card, PageHead } from '@/components/ui';
import { createLeague } from '@/lib/actions/league';
import { timezones } from '@/lib/timezones';

export const metadata: Metadata = { title: 'Create a league' };

export default function NewLeague() {
  return (
    <div className="max-w-xl">
      <PageHead title="Create a league" sub="You can change all of this later." />
      <Card>
        <ActionForm action={createLeague} className="grid gap-5">
          <Field label="League name"><input className="field" name="name" required minLength={3} maxLength={50} /></Field>
          <Field label="Description" hint="Optional. People see this when they open your invitation."><textarea className="field" name="description" rows={2} maxLength={300} /></Field>
          <Field label="Time zone" hint="Deadlines follow this time zone."><select className="field" name="timezone" defaultValue="Europe/London">{timezones().map((z) => <option key={z}>{z}</option>)}</select></Field>
          <Toggle name="requires_approval" label="Approve new members" hint="People with the link ask to join, and you let them in." />
          <Toggle name="auto_approve" label="Approve check-ins automatically" hint="Results confirm themselves after each deadline. Leave off to review every check-in." />
          <div><Submit>Create league</Submit></div>
        </ActionForm>
      </Card>
    </div>
  );
}
