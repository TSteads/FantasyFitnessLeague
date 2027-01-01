import type { Metadata } from 'next';
import { AvatarUpload } from '@/components/avatar-upload';
import { ActionForm, ConfirmButton, Field, Submit } from '@/components/forms';
import { Card, PageHead } from '@/components/ui';
import { logout, setPassword } from '@/lib/actions/auth';
import { deleteAccount, eraseBodyData, updatePrivacy, updateProfile } from '@/lib/actions/player';
import { getViewer, one } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import type { Privacy } from '@/lib/types';

export const metadata: Metadata = { title: 'Settings' };
const KINDS = [['weight', 'Weight', 'Your weigh-ins and weight goal'], ['measurements', 'Measurements', 'Waist, chest and so on'], ['photos', 'Progress photos', 'Every photo you upload'], ['stats', 'Training stats', 'Objective, workouts, lifts and goal progress']] as const;

export default async function Settings() {
  const { me, userId } = await getViewer();
  const db = await createClient();
  const privacy = (await one<Privacy>(db.from('privacy_settings').select('*').eq('user_id', userId).maybeSingle()))!;
  return (
    <div className="grid max-w-2xl gap-5">
      <PageHead title="Settings"><form action={logout}><button className="btn btn-plain">Log out</button></form></PageHead>
      <Card title="Profile"><div className="mb-6 mt-2"><AvatarUpload person={me} /></div>
        <ActionForm action={updateProfile} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Display name"><input className="field" name="display_name" required maxLength={40} defaultValue={me.display_name} /></Field><Field label="Username"><input className="field" name="username" required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" autoCapitalize="none" spellCheck={false} defaultValue={me.username} /></Field></div>
          <Field label="Bio" hint="Up to 200 characters. Your league can read it."><textarea className="field" name="bio" rows={2} maxLength={200} defaultValue={me.bio} /></Field><div><Submit>Save profile</Submit></div>
        </ActionForm></Card>
      <Card title="Who can see what"><p className="mb-5 text-mute">Your points, results and badges are always visible to your league. These are up to you. Notes are never shared.</p>
        <ActionForm action={updatePrivacy} className="grid gap-4">{KINDS.map(([name, label, hint]) => (
          <div key={name} className="grid items-center gap-2 border-b border-line pb-4 sm:grid-cols-[1fr_13rem]"><label htmlFor={`p-${name}`}><span className="block font-medium">{label}</span><span className="text-sm text-mute">{hint}</span></label>
            <select key={privacy[name]} id={`p-${name}`} name={name} className="field" defaultValue={privacy[name]}><option value="private">Only me</option><option value="admins">Me and administrators</option><option value="league">Everyone in my leagues</option></select></div>))}
          <div><Submit>Save privacy</Submit></div></ActionForm></Card>
      <Card title="Password"><ActionForm action={setPassword} className="grid gap-4 sm:grid-cols-2"><Field label="New password"><input className="field" type="password" name="password" autoComplete="new-password" required minLength={8} /></Field><Field label="Repeat it"><input className="field" type="password" name="confirm" autoComplete="new-password" required minLength={8} /></Field><div><Submit className="btn-plain">Change password</Submit></div></ActionForm></Card>
      <Card title="Your data"><div className="grid gap-5">
        <div><p className="font-medium">Delete body data</p><p className="mb-3 mt-1 text-mute">Removes every weight, measurement, note and progress photo. Points you have earned stay.</p><ConfirmButton action={eraseBodyData} label="Delete body data" danger title="Delete your body data?" body="Weights, measurements, notes and photos are deleted from every league. This cannot be undone." confirm="Delete data" /></div>
        <div className="border-t border-line pt-5"><p className="font-medium">Delete account</p><p className="mb-3 mt-1 text-mute">Your league history stays under the name “Former player”. Everything personal is removed.</p>
          <ConfirmButton action={deleteAccount} className="btn-danger" label="Delete account" danger title="Delete your account?" body="You will be logged out and cannot get the account back." confirm="Delete account"><Field label="Type DELETE to confirm"><input className="field" name="confirm" required autoComplete="off" /></Field></ConfirmButton></div></div></Card>
    </div>
  );
}
