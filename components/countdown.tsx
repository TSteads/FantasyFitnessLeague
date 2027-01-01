'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const parts = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  return d > 0 ? [[d, 'd'], [h, 'h'], [m, 'm']] : [[h, 'h'], [m, 'm'], [s % 60, 's']];
};

// Starts from the server's clock, so the first paint matches and a wrong phone clock does no harm.
export function Countdown({ to, now, className = '' }: { to: string; now: number; className?: string }) {
  const end = Date.parse(to);
  const [left, setLeft] = useState(end - now);
  const router = useRouter();
  useEffect(() => {
    const started = performance.now();
    const timer = setInterval(() => {
      const next = end - now - (performance.now() - started);
      setLeft(next);
      if (next <= 0) { clearInterval(timer); router.refresh(); }
    }, 1000);
    return () => clearInterval(timer);
  }, [end, now, router]);
  return (
    <span role="timer" className={`num inline-flex gap-2 ${left < 86_400_000 ? 'text-warn' : ''} ${className}`}>
      {parts(left).map(([n, unit]) => <span key={unit}>{String(n).padStart(2, '0')}<span className="text-[0.55em] font-medium text-mute">{unit}</span></span>)}
    </span>
  );
}
