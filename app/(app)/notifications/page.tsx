import type { Metadata } from 'next';
import { ActionForm, Submit } from '@/components/forms';
import { Card, Empty, PageHead } from '@/components/ui';
import { markRead, openNotification } from '@/lib/actions/player';
import { getViewer, rows } from '@/lib/data';
import { ago } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { Notification } from '@/lib/types';

export const metadata: Metadata = { title: 'Notifications' };

export default async function Notifications() {
  const { unread } = await getViewer();
  const db = await createClient();
  const list = await rows<Notification>(db.from('notifications').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50));
  return (
    <div className="max-w-2xl">
      <PageHead title="Notifications">{unread > 0 && <ActionForm action={markRead}><Submit className="btn-plain">Mark all as read</Submit></ActionForm>}</PageHead>
      <Card flush>
        {list.length ? (
          <ul>{list.map((n) => (
            <li key={n.id} className="border-t border-line first:border-0">
              <form action={openNotification}><button name="id" value={n.id} className="flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-raised/50 active:bg-raised sm:px-5">
                <span className={`mt-2 size-2 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-lime'}`}>{!n.read_at && <span className="sr-only">Unread</span>}</span>
                <span className="min-w-0 flex-1"><span className="block font-medium">{n.title}</span>{n.body && <span className="block text-mute">{n.body}</span>}</span>
                <time className="shrink-0 text-sm text-mute" dateTime={n.created_at}>{ago(n.created_at)}</time>
              </button></form>
            </li>))}</ul>
        ) : <div className="px-5"><Empty title="Nothing yet">Results, deadlines and league news will show up here.</Empty></div>}
      </Card>
    </div>
  );
}
