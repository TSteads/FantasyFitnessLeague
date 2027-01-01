'use client';

import { useLinkStatus } from 'next/link';
import { createPortal } from 'react-dom';

// Put inside a link: a thin line runs along the top of the page while its destination loads.
export function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? createPortal(<span aria-hidden className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left animate-progress bg-lime" />, document.body) : null;
}
