'use client';

import type { ReactNode } from 'react';

// A menu that submits its form as soon as a choice is made.
export function AutoSelect({ action, name, value, label, children, className = '', tall }: {
  action: (form: FormData) => Promise<void>; name: string; value: string; label: string; children: ReactNode; className?: string; tall?: boolean;
}) {
  return (
    <form action={action} className={`min-w-0 ${className}`}>
      <select key={value} name={name} defaultValue={value} aria-label={label} onChange={(e) => e.currentTarget.form?.requestSubmit()} className={`field h-10 truncate font-medium ${tall ? '' : 'h-9!'}`}>{children}</select>
    </form>
  );
}
