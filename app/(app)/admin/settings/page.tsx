import type { Metadata } from 'next';
import { ActionForm, ConfirmButton, Field, Submit, Toggle } from '@/components/forms';
import { Card } from '@/components/ui';
import { archiveLeague, updateLeague } from '@/lib/actions/league';
import { requireAdmin } from '@/lib/data';
import { timezones } from '@/lib/timezones';

export const metadata: Metadata = { title: 'League settings' };

export default async function AdminSettings() {
  const { league, isOwner } = await requireAdmin();
  return (
    <div className="grid max-w-xl gap-5">
      <Card title="League settings">
        <ActionForm key={league.id} action={updateLeague} hidden={{ league: league.id }} className="grid gap-5">
          <Field label="League name"><input className="field" name="name" required minLength={3} maxLength={50} defaultValue={league.name} /></Field>
          <Field label="Description"><textarea className="field" name="description" rows={2} maxLength={300} defaultValue={league.description} /></Field>
          <Field label="Time zone" hint="Fixed while a season is running."><select className="field" name="timezone" defaultValue={league.timezone}>{timezones(league.timezone).map((z) => <option key={z}>{z}</option>)}</select></Field>
          <Toggle name="requires_approval" label="Approve new members" hint="People with the link ask to join, and you let them in." defaultChecked={league.requires_approval} />
          <Toggle name="auto_approve" label="Approve check-ins automatically" hint="Results confirm themselves after each deadline." defaultChecked={league.auto_approve} />
          <div><Submit>Save settings</Submit></div>
        </ActionForm>
      </Card>
      {isOwner && !league.is_demo && <Card title={league.archived_at ? 'Restore league' : 'Archive league'}>
        <p className="text-soft">{league.archived_at ? 'This league is read-only. Restore it to run another season.' : 'Archiving makes the league read-only. Everyone keeps access to the history.'}</p>
        <div className="mt-4"><ConfirmButton action={archiveLeague} hidden={{ league: league.id, archived: String(!league.archived_at) }} className="btn-plain" label={league.archived_at ? 'Restore league' : 'Archive league'} title={league.archived_at ? 'Restore this league?' : 'Archive this league?'} body={league.archived_at ? 'You can create a new season again.' : 'Nobody can join or start a season until you restore it.'} confirm={league.archived_at ? 'Restore' : 'Archive'} /></div>
      </Card>}
    </div>
  );
}
