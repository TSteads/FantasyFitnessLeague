import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { ActionForm, ConfirmButton, CopyButton, Field, ShareButton, Submit } from '@/components/forms';
import { Avatar } from '@/components/kit';
import { Card, Empty, Notice } from '@/components/ui';
import { createInvitation, decideMembership, removeMember, revokeInvitation, setRole, transferOwnership } from '@/lib/actions/league';
import { decideGoal } from '@/lib/actions/season';
import { requireAdmin, rows } from '@/lib/data';
import { ago, categoryName, date, goalTypeName, plural } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Goal } from '@/lib/types';

export const metadata: Metadata = { title: 'Members' };
type Invitation = { id: string; code: string; max_uses: number | null; uses: number; expires_at: string | null; revoked_at: string | null };

export default async function Members({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const ctx = await requireAdmin();
  const { league, members, people, season, nowMs } = ctx;
  const { welcome } = await searchParams;
  const db = await createClient();
  const [invitations, goals, h] = await Promise.all([
    rows<Invitation>(db.from('invitations').select('*').eq('league_id', league.id).order('created_at', { ascending: false })),
    season ? rows<Goal>(db.from('goals').select('*').eq('season_id', season.id).in('status', ['active', 'pending'])) : [],
    headers(),
  ]);
  const live = invitations.filter((i) => !i.revoked_at && (!i.expires_at || Date.parse(i.expires_at) > nowMs) && (!i.max_uses || i.uses < i.max_uses));
  const base = (process.env.NEXT_PUBLIC_SITE_URL || `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('x-forwarded-host') ?? h.get('host')}`).replace(/\/$/, '');
  const waiting = members.filter((m) => m.status === 'pending');
  const active = members.filter((m) => m.status === 'active').sort((a, b) => ['owner', 'admin', 'member'].indexOf(a.role) - ['owner', 'admin', 'member'].indexOf(b.role));
  const requests = goals.filter((g) => g.status === 'pending');
  const main = live[0];
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
      <div className="grid min-w-0 gap-5">
        {welcome && <Notice><p className="font-semibold">{league.name} is ready</p><p className="mt-1 text-soft">Share the invitation link, then <Link href="/admin/season" className="link">create your first season</Link>.</p></Notice>}
        {waiting.length > 0 && <Card title="Requests to join" flush><ul>{waiting.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 sm:px-5"><Avatar person={people[m.user_id]} /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{people[m.user_id]?.display_name}</p><p className="text-sm text-mute">@{people[m.user_id]?.username}, {ago(m.requested_at, nowMs)}</p></div>
            <ActionForm action={decideMembership} hidden={{ id: m.id, accept: 'true' }}><Submit className="btn-primary btn-sm">Approve</Submit></ActionForm><ActionForm action={decideMembership} hidden={{ id: m.id, accept: 'false' }}><Submit className="btn-plain btn-sm">Decline</Submit></ActionForm></li>))}</ul></Card>}
        {requests.length > 0 && <Card title="Goal changes to approve" flush><ul>{requests.map((g) => (
          <li key={g.id} className="border-t border-line px-4 py-4 sm:px-5"><p className="font-semibold">{people[g.user_id]?.display_name}</p><p className="mt-1">{g.objective}</p>
            <p className="mt-1 text-sm text-mute">{categoryName[g.category]}, {goalTypeName[g.goal_type].toLowerCase()}{g.change_pct != null && ` ${g.change_pct}%`}, {plural(g.weekly_workouts, 'workout')} a week. Reason: {g.change_reason}</p>
            <div className="mt-3 flex gap-2"><ActionForm action={decideGoal} hidden={{ id: g.id, approve: 'true' }}><Submit className="btn-primary btn-sm">Approve</Submit></ActionForm><ActionForm action={decideGoal} hidden={{ id: g.id, approve: 'false' }}><Submit className="btn-plain btn-sm">Decline</Submit></ActionForm></div></li>))}</ul></Card>}
        <Card title={plural(active.length, 'member')} flush>
          <ul>{active.map((m) => {
            const p = people[m.user_id];
            const goal = goals.find((g) => g.user_id === m.user_id && g.status === 'active');
            const manageable = m.role !== 'owner' && !p?.is_demo;
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 sm:px-5">
                <Avatar person={p} />
                <div className="min-w-0 flex-1 basis-40"><Link href={`/players/${m.user_id}`} className="block truncate font-semibold hover:underline">{p?.display_name}</Link>
                  <p className="text-sm text-mute">{{ owner: 'Owner', admin: 'Administrator', member: 'Member' }[m.role]}{season && ['setup', 'active'].includes(season.status) && (goal ? `, ${goal.objective.toLowerCase().slice(0, 60)}` : ', no goal set')}</p></div>
                {manageable && <div className="flex flex-wrap gap-1">
                  {ctx.isOwner && <ConfirmButton action={setRole} hidden={{ id: m.id, role: m.role === 'admin' ? 'member' : 'admin' }} className="btn-quiet btn-sm" label={m.role === 'admin' ? 'Remove as admin' : 'Make admin'} title={m.role === 'admin' ? `Remove ${p?.display_name} as administrator?` : `Make ${p?.display_name} an administrator?`} body={m.role === 'admin' ? 'They stay in the league as a member.' : 'They can approve check-ins, manage members and change league settings.'} confirm={m.role === 'admin' ? 'Remove as admin' : 'Make admin'} />}
                  {ctx.isOwner && <ConfirmButton action={transferOwnership} hidden={{ id: m.id }} className="btn-quiet btn-sm" label="Make owner" danger title={`Hand the league to ${p?.display_name}?`} body="They get final control. You become an administrator and cannot undo this yourself." confirm="Transfer ownership" />}
                  {(m.role === 'member' || ctx.isOwner) && <ConfirmButton action={removeMember} hidden={{ id: m.id }} className="btn-quiet btn-sm" label="Remove" danger title={`Remove ${p?.display_name}?`} body="They lose access straight away. Their past results stay in the history, and they score 0 in remaining fixtures." confirm="Remove player" />}
                </div>}
              </li>
            );
          })}</ul>
        </Card>
      </div>
      <Card title="Invite friends">
        {league.is_demo ? <p className="text-mute">Real people cannot join the demo league. Create your own to invite friends.</p> : (
          <>
            {main ? <>
              <p className="text-sm text-mute">Join code</p><p className="num mt-1.5 select-all text-4xl tracking-[0.08em]">{main.code}</p>
              <p className="mt-4 break-all rounded-lg bg-panel px-3 py-2.5 text-sm text-soft">{base}/join/{main.code}</p>
              <div className="mt-3 flex flex-wrap gap-2"><ShareButton url={`${base}/join/${main.code}`} title={`Join ${league.name}`} /><CopyButton value={main.code} label="Copy code" className="btn-plain" /></div>
            </> : <Empty title="No active invitation">Create one below to let people join.</Empty>}
            {live.length > 0 && <ul className="mt-6 border-t border-line">{live.map((i) => (
              <li key={i.id} className="flex items-center gap-2 border-b border-line py-2.5"><span className="min-w-0 flex-1"><span className="num text-lg tracking-wider">{i.code}</span><span className="block text-sm text-mute">Used {i.uses}{i.max_uses ? ` of ${i.max_uses}` : ''} times{i.expires_at && `, until ${date(i.expires_at, league.timezone)}`}</span></span>
                <CopyButton value={`${base}/join/${i.code}`} label="Copy link" className="btn-quiet btn-sm" /><ConfirmButton action={revokeInvitation} hidden={{ id: i.id }} className="btn-quiet btn-sm" label="Revoke" danger title="Revoke this invitation?" body="The link and code stop working. People who already joined stay." confirm="Revoke" /></li>))}</ul>}
            <ActionForm action={createInvitation} hidden={{ league: league.id }} className="mt-6 grid gap-4"><p className="font-semibold">New invitation</p>
              <div className="grid grid-cols-2 gap-3"><Field label="Uses"><select className="field" name="max_uses" defaultValue=""><option value="">Unlimited</option><option value="1">1</option><option value="5">5</option><option value="20">20</option></select></Field><Field label="Expires"><select className="field" name="expires_days" defaultValue="7"><option value="">Never</option><option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option></select></Field></div>
              <div><Submit className="btn-plain">Create invitation</Submit></div></ActionForm>
          </>
        )}
      </Card>
    </div>
  );
}
