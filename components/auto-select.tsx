'use client';

import type { ReactNode } from 'react';

// A menu that submits its form as soon as a choice is made.
export function AutoSelect({ action, name, value, label, children, className = '' }: {
  action: (form: FormData) => Promise<void>; name: string; value: string; label: string; children: ReactNode; className?: string;
}) {
  return (
    <form action={action}>
      <select key={value} name={name} defaultValue={value} aria-label={label} onChange={(e) => e.currentTarget.form?.requestSubmit()} className={`field h-10 max-w-full truncate font-medium ${className}`}>{children}</select>
    </form>
  );
}
