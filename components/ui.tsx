import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { categoryName, pts } from '@/lib/format';
import type { Category } from '@/lib/types';
import { LinkPending } from './link-pending';
import { ScrollStrip } from './scroll-strip';

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-4xl sm:text-[44px]">{title}</h1>
        {sub && <p className="mt-2 text-mute">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export function Card({ title, action, children, className = '', flush }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={`card min-w-0 ${className}`}>
      {title && (
        <div className="flex min-h-14 items-center justify-between gap-3 px-4 pt-3 sm:px-5">
          <h2 className="text-xl">{title}</h2>
          {action}
        </div>
      )}
      <div className={flush ? 'pb-2' : `px-4 pb-5 sm:px-5 ${title ? 'pt-1' : 'pt-5'}`}>{children}</div>
    </section>
  );
}
export const More = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="-mr-2 rounded-md px-2 py-1.5 text-sm font-medium text-soft hover:bg-raised hover:text-ink">{children}<LinkPending /></Link>
);

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 py-4">
      <div>
        <p className="font-semibold">{title}</p>
        {children && <p className="mt-1 max-w-prose text-mute">{children}</p>}
      </div>
      {action}
    </div>
  );
}

export function Figure({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-mute">{label}</p>
      <p className="num mt-1.5 text-[34px]">{value}</p>
      {note && <div className="mt-1.5 text-sm text-mute">{note}</div>}
    </div>
  );
}

const CATEGORY_MARK: Record<Category, ReactNode> = {
  cutting: <path d="M3 4h10L8 12Z" />, bulking: <path d="M3 12h10L8 4Z" />, maintenance: <path d="M2.5 6.5h11v3h-11z" />,
};
export const CategoryTag = ({ category }: { category: Category }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-mute" title={categoryName[category]}>
    <svg viewBox="0 0 16 16" className="size-3 shrink-0 fill-soft" aria-hidden="true">{CATEGORY_MARK[category]}</svg>
    {categoryName[category]}
  </span>
);

export function Movement({ now, before }: { now: number; before: number | null }) {
  const change = before == null ? 0 : before - now;
  const text = change > 0 ? `Up ${change}` : change < 0 ? `Down ${-change}` : 'No change';
  return (
    <span className={`inline-flex items-center gap-0.5 text-[13px] font-medium tabular-nums ${change > 0 ? 'text-up' : change < 0 ? 'text-down' : 'text-mute'}`} title={text}>
      {change > 0 ? <ArrowUp className="size-3.5" aria-hidden /> : change < 0 ? <ArrowDown className="size-3.5" aria-hidden /> : <Minus className="size-3.5" aria-hidden />}
      <span aria-hidden>{change ? Math.abs(change) : ''}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

const RESULT = {
  W: ['bg-up text-bg', 'Win'], D: ['bg-edge text-ink', 'Draw'], L: ['bg-down/90 text-bg', 'Loss'], B: ['border border-edge text-mute', 'Bye'],
} as const;
export const ResultMark = ({ result }: { result: keyof typeof RESULT }) => (
  <span title={RESULT[result][1]} className={`grid size-[22px] place-items-center rounded-[5px] text-xs font-bold ${RESULT[result][0]}`}>
    <span aria-hidden>{result === 'B' ? '–' : result}</span><span className="sr-only">{RESULT[result][1]}</span>
  </span>
);
export const ResultForm = ({ form }: { form: (keyof typeof RESULT)[] | null }) =>
  form?.length ? <span className="inline-flex gap-1">{form.map((r, i) => <ResultMark key={i} result={r} />)}</span> : <span className="text-mute">No results yet</span>;

// Last five scores as small columns, newest on the right.
export function PointsForm({ form, max }: { form: number[] | null; max: number }) {
  if (!form?.length) return <span className="text-mute">–</span>;
  return (
    <span className="inline-flex h-6 items-end gap-1" role="img" aria-label={`Last scores: ${form.map(pts).join(', ')}`} title={form.map(pts).join(', ')}>
      {form.map((v, i) => (
        <span key={i} className={`w-2 rounded-t-[2px] ${i === form.length - 1 ? 'bg-lime' : 'bg-edge'}`} style={{ height: `${Math.max((Number(v) / max) * 100, 8)}%` }} />
      ))}
    </span>
  );
}

export function Bar({ value, max, tone = 'bg-lime' }: { value: number; max: number; tone?: string }) {
  return (
    <span className="block h-2 overflow-hidden rounded-full bg-raised">
      <span className={`block h-full origin-left animate-grow rounded-full transition-[width] duration-700 ease-out-soft ${tone}`} style={{ width: `${max > 0 ? Math.min((value / max) * 100, 100) : 0}%` }} />
    </span>
  );
}

export const PARTS = [
  ['goal', 'Personal goal', '#87ab12'], ['workouts', 'Workouts', '#3987e5'], ['nutrition', 'Nutrition', '#d55181'], ['checkin', 'On-time check-in', '#c98500'],
] as const;
export function Breakdown({ points, max }: { points: Record<'goal' | 'workouts' | 'nutrition' | 'checkin', number>; max: Record<'goal' | 'workouts' | 'nutrition' | 'checkin', number> }) {
  return (
    <ul className="grid gap-3">
      {PARTS.filter(([key]) => max[key] > 0).map(([key, label, colour]) => (
        <li key={key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5">
          <span className="text-soft">{label}</span>
          <span className="num text-lg">{pts(points[key])}<span className="text-mute"> / {pts(max[key])}</span></span>
          <span className="col-span-2 block h-1.5 overflow-hidden rounded-full bg-raised">
            <span className="block h-full origin-left animate-grow rounded-full transition-[width] duration-700 ease-out-soft" style={{ width: `${(points[key] / max[key]) * 100}%`, background: colour }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export const Tabs = ({ items, current, label }: { items: { href: string; label: string; count?: number }[]; current: string; label: string }) => (
  <ScrollStrip label={label} current={current} className="-mx-4 mb-6 border-b border-line px-4 sm:mx-0 sm:px-0">
    <ul className="flex w-max gap-6 pr-4 sm:pr-0">
      {items.map((t) => (
        <li key={t.href}>
          <Link href={t.href} className="tab" aria-current={t.href === current ? 'page' : undefined}>
            {t.label}{t.count ? <span className="ml-2 grid h-5 min-w-5 place-items-center rounded-full bg-lime px-1.5 text-xs font-bold text-bg">{t.count}</span> : null}<LinkPending />
          </Link>
        </li>
      ))}
    </ul>
  </ScrollStrip>
);

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn'; children: ReactNode }) {
  return <div className={`mb-5 rounded-xl border px-4 py-3 ${tone === 'warn' ? 'border-warn/40 bg-warn/8' : 'border-line bg-raised/60'}`} role="status">{children}</div>;
}
