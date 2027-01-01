import type { Achievement, PlayerAchievement } from '@/lib/types';
import { Badge } from './trophy';

export function BadgeGrid({ all, earned, showLocked }: { all: Achievement[]; earned: PlayerAchievement[]; showLocked?: boolean }) {
  const count = (code: string) => earned.filter((e) => e.code === code).length;
  const list = all.filter((a) => showLocked || count(a.code));
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-6">{list.map((a) => {
      const n = count(a.code);
      return <li key={a.code} className="flex flex-col items-center text-center"><span className="relative"><Badge code={a.code} tier={a.tier} earned={n > 0} size="size-16" />{n > 1 && <span className="num absolute -right-2 -top-1 rounded-full bg-raised px-2 py-1 text-sm">×{n}</span>}</span>
        <span className={`mt-2 font-semibold leading-tight ${n ? '' : 'text-mute'}`}>{a.name}</span><span className="mt-1 text-sm leading-snug text-mute">{n ? a.description : `Not earned yet. ${a.description}`}</span></li>;
    })}</ul>
  );
}
