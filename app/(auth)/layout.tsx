import Link from 'next/link';
import type { ReactNode } from 'react';
import { Shirt } from '@/components/kit';
import { Pitch } from '@/components/match';
import { Logo } from '@/components/trophy';

// A plain form on a phone. Wide screens get a match poster alongside.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[minmax(28rem,1fr)_1.2fr]">
      <main className="mx-auto flex w-full max-w-md animate-page flex-col justify-center px-5 py-12">
        <Link href="/" className="mb-8 flex items-center gap-3 self-start"><Logo /><span className="font-display text-xl font-semibold">Fantasy Fitness League</span></Link>
        {children}
      </main>
      <aside aria-hidden className="sticky top-0 m-4 hidden h-[calc(100dvh-2rem)] flex-col justify-between overflow-hidden rounded-3xl border border-line bg-card p-10 shadow-lift lg:flex xl:p-14">
        <Pitch home="a7" away="k2" />
        <p className="relative font-display text-6xl font-semibold leading-[0.95] xl:text-7xl 3xl:text-8xl">Your mates.<br />Your goals.<br />One table.</p>
        <div className="relative flex items-center justify-between">
          {['a7', 'm3', 'q9', 'k2'].map((seed, i) => <span key={seed} className={`size-20 overflow-hidden rounded-2xl ring-1 ring-white/10 xl:size-28 ${i % 2 ? 'rotate-3' : '-rotate-3'}`}><Shirt seed={seed} label={['Y O', 'U R', 'T E', 'A M'][i]} /></span>)}
        </div>
      </aside>
    </div>
  );
}
