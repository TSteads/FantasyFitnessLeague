'use client';

import { usePathname } from 'next/navigation';
import { Tabs } from './ui';

export const LeagueTabs = () => (
  <Tabs label="League" current={usePathname()} items={[
    { href: '/league', label: 'Tables' }, { href: '/league/awards', label: 'Awards' }, { href: '/league/cup', label: 'Cup' }, { href: '/league/history', label: 'Past seasons' }, { href: '/league/members', label: 'Players' },
  ]} />
);
