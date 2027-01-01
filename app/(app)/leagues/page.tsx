import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, ConfirmButton, Field, Submit } from '@/components/forms';
import { Card, Empty, Notice, PageHead } from '@/components/ui';
import { leaveLeague, loadDemo, openInvite, removeDemo, switchLeague } from '@/lib/actions/league';
import { getViewer } from '@/lib/data';

export const metadata: Metadata = { title: 'Your leagues' };

export default async function Leagues({ searchParams }: { searchParams: Promise<{ requested?: string }> }) {
  const { leagues, current } = await getViewer();
  const { requested } = await searchParams;
  const real = leagues.filter((l) => !l.league.is_demo);
  const demo = leagues.find((l) => l.league.is_demo);
  return (
    <>
      <PageHead title="Your leagues"><Link href="/leagues/new" className="btn btn-primary">Create a league</Link></PageHead>
      {requested && <Notice>Request sent. You will get a notification when an administrator lets you in.</Notice>}
      <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Leagues you are in" flush>
          {real.length ? (
            <ul>
              {real.map(({ league, role, pending }) => (
                <li key={league.id} className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-4 first:border-0 sm:px-5">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate font-semibold">{league.name}</p>
                    <p className="text-sm text-mute">{pending ? 'Waiting for approval' : role === 'owner' ? 'You own this league' : role === 'admin' ? 'Administrator' : 'Member'}{league.archived_at && ', archived'}</p>
                  </div>
                  {!pending && (league.id === current?.league.id ? <span className="text-sm text-lime">Selected</span> : <form action={switchLeague}><input type="hidden" name="league" value={league.id} /><button className="btn btn-plain btn-sm">Open</button></form>)}
                  {role !== 'owner' && <ConfirmButton action={leaveLeague} hidden={{ league: league.id }} danger className="btn-quiet btn-sm" label={pending ? 'Withdraw' : 'Leave'} title={`Leave ${league.name}?`} confirm={pending ? 'Withdraw request' : 'Leave league'} body={pending ? 'Your request to join will be withdrawn.' : 'Your past results stay in the league history. In a running season you score 0 for the remaining gameweeks.'} />}
                </li>
              ))}
            </ul>
          ) : <div className="px-4 pb-3 sm:px-5"><Empty title="You are not in a league yet">Create one and share the link, or enter a code from a friend.</Empty></div>}
        </Card>
        <div className="grid gap-5">
          <Card title="Join with a code">
            <ActionForm action={openInvite} className="grid gap-4">
              <Field label="Join code" hint="8 characters, or paste the whole link."><input className="field uppercase placeholder:normal-case" name="code" required autoComplete="off" autoCapitalize="characters" spellCheck={false} /></Field>
              <Submit className="btn-plain">Find league</Submit>
            </ActionForm>
          </Card>
          <Card title="Look around first">
            <p className="text-soft">The demo league has six fictional players, a finished season and one in progress. Only you can see it.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {demo && <form action={switchLeague}><input type="hidden" name="league" value={demo.league.id} /><button className="btn btn-primary">Open demo</button></form>}
              {demo ? <ConfirmButton action={loadDemo} label="Reset" title="Reset the demo league?" body="It goes back to its original state. Your real leagues are not affected." confirm="Reset demo" />
                : <ActionForm action={loadDemo}><Submit className="btn-plain">Load demo league</Submit></ActionForm>}
              {demo && <ConfirmButton action={removeDemo} className="btn-quiet" label="Remove" danger title="Remove the demo league?" body="You can load it again at any time." confirm="Remove demo" />}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
