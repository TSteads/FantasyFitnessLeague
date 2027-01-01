'use client';

import { LoadError } from '@/components/load-error';

// Covers faults in the page frame itself, such as the league menu.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="mx-auto max-w-lg px-5 py-20"><LoadError reset={reset} /></main>;
}
