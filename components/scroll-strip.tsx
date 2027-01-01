'use client';

import { type ReactNode, useEffect, useRef } from 'react';

// A row that scrolls sideways on small screens and keeps the current item in view.
// It is positioned so that hidden labels inside it cannot widen the page.
export function ScrollStrip({ label, current, className = '', children }: { label: string; current: string | number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = ref.current;
    const item = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (strip && item) strip.scrollLeft += item.getBoundingClientRect().left + item.offsetWidth / 2 - strip.getBoundingClientRect().left - strip.clientWidth / 2;
  }, [current]);
  return <nav ref={ref} aria-label={label} className={`relative overflow-x-auto [scrollbar-width:none] ${className}`}>{children}</nav>;
}
