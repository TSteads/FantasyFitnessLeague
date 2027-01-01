import type { ReactNode } from 'react';
import { AdminTabs } from '@/components/admin-tabs';
import { PageHead } from '@/components/ui';
import { requireAdmin } from '@/lib/data';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const ctx = await requireAdmin();
  return <><PageHead title="Administration" sub={ctx.league.name} /><AdminTabs requests={ctx.members.filter((m) => m.status === 'pending').length} />{children}</>;
}
