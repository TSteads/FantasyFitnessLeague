import type { ReactNode } from 'react';

// Re-created on every page change, so each page eases in.
export default function Template({ children }: { children: ReactNode }) {
  return <div className="animate-page">{children}</div>;
}
