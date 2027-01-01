'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { clearDrafts } from '@/lib/use-draft';

// Brings in what friends have done when you come back to the page, and once a minute while you watch it.
// It waits while you are typing or a dialog is open, and stops asking once nobody has touched the page for ten minutes.
export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now(), touched = last;
    const touch = () => { touched = Date.now(); };
    const go = (gap: number) => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - last < gap) return;
      if (document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea, select')) return;
      last = Date.now();
      router.refresh();
    };
    const back = () => go(15_000);
    const timer = setInterval(() => { if (Date.now() - touched < 600_000) go(55_000); }, 60_000);
    const signs = ['pointerdown', 'pointermove', 'keydown', 'scroll'] as const;
    for (const s of signs) window.addEventListener(s, touch, { passive: true });
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { clearInterval(timer); for (const s of signs) window.removeEventListener(s, touch); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [router]);
  return null;
}

// On the log-in page: whoever logs in next on this device starts clean.
export function ClearDrafts() {
  useEffect(clearDrafts, []);
  return null;
}
