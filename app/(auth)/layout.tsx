import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/trophy';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-12">
      <Link href="/" className="mb-8 flex items-center gap-3 self-start"><Logo /><span className="font-display text-xl font-semibold">Fantasy Fitness League</span></Link>
      {children}
    </main>
  );
}
