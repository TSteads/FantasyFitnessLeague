'use client';

import { useState } from 'react';
import { setAvatar } from '@/lib/actions/player';
import { shrink } from '@/lib/image';
import { createClient } from '@/lib/supabase/browser';
import type { Profile } from '@/lib/types';
import { useToast } from './forms';
import { Avatar } from './kit';

export function AvatarUpload({ person }: { person: Profile }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = async (work: () => Promise<{ ok?: string; error?: string }>) => {
    setBusy(true);
    try { const r = await work(); toast(r.error ?? r.ok ?? '', Boolean(r.error)); } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };
  const upload = (file: File) => run(async () => {
    const path = `${person.id}/${crypto.randomUUID()}.jpg`;
    const { error } = await createClient().storage.from('avatars').upload(path, await shrink(file, 400, true), { contentType: 'image/jpeg' });
    return error ? { error: 'The picture could not be uploaded. Please try again.' } : setAvatar(path);
  });
  return (
    <div className="flex items-center gap-5">
      <Avatar person={person} size="lg" />
      <div className="flex flex-wrap gap-2">
        <label className={`btn btn-plain has-focus-visible:outline-2 has-focus-visible:outline-lime ${busy ? 'pointer-events-none opacity-50' : ''}`}>{busy ? 'Working…' : person.avatar_path ? 'Change picture' : 'Upload a picture'}
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} /></label>
        {person.avatar_path && <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => run(() => setAvatar(null))}>Remove</button>}
      </div>
    </div>
  );
}
