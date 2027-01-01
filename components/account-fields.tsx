'use client';

import { Check, Eye, EyeOff, Loader2, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

const SAY: Record<string, string> = { taken: 'That username is taken', reserved: 'That username is reserved', invalid: 'Use 3 to 20 letters, numbers or underscores' };

// Checks the name against the database as it is typed, so a clash is known before the form is sent.
export function UsernameField({ current = '', hint }: { current?: string; hint?: string }) {
  const id = useId();
  const [name, setName] = useState(current);
  const [answer, setAnswer] = useState<{ name: string; status: string | null }>({ name: '', status: null });
  const mine = name.toLowerCase() === current.toLowerCase();
  const valid = /^[A-Za-z0-9_]{3,20}$/.test(name);
  useEffect(() => {
    if (!valid || mine) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { status } = await (await fetch(`/api/username?name=${encodeURIComponent(name)}`, { signal: stop.signal })).json();
        setAnswer({ name, status });
      } catch { /* typing went on, or the connection dropped: the form still checks */ }
    }, 300);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [name, valid, mine]);
  const status = !name || mine ? null : !valid ? (name.length < 3 && /^\w*$/.test(name) ? null : 'invalid') : answer.name === name ? answer.status : 'checking';
  const bad = status === 'taken' || status === 'reserved' || status === 'invalid';
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block font-medium">Username</label>
      <div className="relative">
        <input id={id} className={`field pr-10 ${bad ? 'border-down! ' : ''}`} name="username" autoComplete="username" required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" title="3 to 20 letters, numbers or underscores"
          autoCapitalize="none" autoCorrect="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={bad || undefined} aria-describedby={`${id}-hint`} />
        <span className="pointer-events-none absolute right-3 top-3.5" aria-hidden>{status === 'checking' ? <Loader2 className="size-4 animate-spin text-mute" /> : status === 'free' ? <Check className="size-4 text-up" /> : bad ? <X className="size-4 text-down" /> : null}</span>
      </div>
      <p id={`${id}-hint`} aria-live="polite" className={`mt-1.5 text-sm ${bad ? 'text-down' : status === 'free' ? 'text-up' : 'text-mute'}`}>{bad ? `${SAY[status]}.` : status === 'free' ? `${name} is available.` : hint ?? '3 to 20 letters, numbers or underscores.'}</p>
    </div>
  );
}

export function PasswordField({ label = 'Password', name = 'password', fresh }: { label?: string; name?: string; fresh?: boolean }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}</label>
      <div className="relative">
        <input id={id} className="field pr-12" type={shown ? 'text' : 'password'} name={name} autoComplete={fresh ? 'new-password' : 'current-password'} required minLength={fresh ? 8 : undefined} autoCapitalize="none" spellCheck={false} aria-describedby={fresh ? `${id}-hint` : undefined} />
        <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-mute hover:text-ink">{shown ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}</button>
      </div>
      {fresh && <p id={`${id}-hint`} className="mt-1.5 text-sm text-mute">At least 8 characters. Three random words work well.</p>}
    </div>
  );
}
