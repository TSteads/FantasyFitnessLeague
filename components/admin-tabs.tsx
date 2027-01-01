'use client';

import { usePathname } from 'next/navigation';
import { Tabs } from './ui';

export const AdminTabs = ({ requests }: { requests: number }) => (
  <Tabs label="Administration" current={usePathname()} items={[
    { href: '/admin', label: 'Check-ins' }, { href: '/admin/members', label: 'Members', count: requests }, { href: '/admin/season', label: 'Season' },
    { href: '/admin/scoring', label: 'Scoring' }, { href: '/admin/cup', label: 'Cup' }, { href: '/admin/settings', label: 'Settings' }, { href: '/admin/log', label: 'Log' },
  ]} />
);
