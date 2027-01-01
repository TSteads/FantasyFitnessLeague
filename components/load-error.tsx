'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Loader2 } from 'lucide-react';

export function LoadError({ reset }: { reset: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <div className="card max-w-lg p-6">
      <h1 className="text-3xl">This page did not load</h1>
      <p className="mt-2 text-soft">The league data could not be reached. Anything you already submitted is safe. Check your connection and try again.</p>
      <button type="button" className="btn btn-primary mt-5" disabled={busy} onClick={() => start(() => { router.refresh(); reset(); })}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />}Try again</button>
    </div>
  );
}
