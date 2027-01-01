import type { ReactNode } from 'react';
import { LeagueTabs } from '@/components/league-tabs';
import { PageHead } from '@/components/ui';
import { getLeague } from '@/lib/data';

export default async function LeagueLayout({ children }: { children: ReactNode }) {
  const { league, season, lastWeek } = await getLeague();
  const where = season && (season.status === 'setup' ? `${season.name} starts soon` : season.status === 'completed' ? `${season.name}, final` : lastWeek ? `${season.name}, after gameweek ${lastWeek.number} of ${season.weeks}` : `${season.name}, gameweek 1 of ${season.weeks}`);
  return <><PageHead title={league.name} sub={where || league.description} /><LeagueTabs />{children}</>;
}
