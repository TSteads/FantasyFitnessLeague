'use client';

import { Loader2, X } from 'lucide-react';
import { createContext, type ReactNode, startTransition, useActionState, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useFormStatus } from 'react-dom';
import type { ActionState } from '@/lib/actions/run';

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;
type Toast = { id: number; text: string; error?: boolean };
const ToastContext = createContext<(text: string, error?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const drop = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));
  const show = useCallback((text: string, error?: boolean) => {
    const id = next.current++;
    setToasts((t) => [...t.slice(-2), { id, text, error }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), error ? 8000 : 4000);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex flex-col items-center gap-2 md:bottom-6 md:left-auto md:right-6 md:items-end">
        {toasts.map((t) => (
          <div key={t.id} className={`pointer-events-auto flex w-full max-w-sm animate-rise items-start gap-3 rounded-xl border bg-raised py-3 pl-4 pr-2 shadow-lift ${t.error ? 'border-down/60' : 'border-lime/50'}`}>
            <p className="flex-1 py-1">{t.text}</p>
            <button type="button" onClick={() => drop(t.id)} className="grid size-8 place-items-center rounded-md text-mute hover:text-ink" aria-label="Dismiss"><X className="size-4" /></button>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

export function Submit({ children, className = 'btn-primary', disabled, pending }: { children: ReactNode; className?: string; disabled?: boolean; pending?: boolean }) {
  const status = useFormStatus();
  const busy = pending || status.pending;
  return (
    <button type="submit" className={`btn ${className}`} disabled={disabled || busy} aria-busy={busy}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}{children}
    </button>
  );
}

// A form wired to a server action. The result shows beside the button and as a notification.
// React empties a form once its action returns, even when it failed, so the form is sent by hand: a mistake never costs what was typed.
export function ActionForm({ action, children, className, hidden, quiet, clear, onDone }: {
  action: Action; children: ReactNode; className?: string; hidden?: Record<string, string>; quiet?: boolean; clear?: boolean; onDone?: () => void;
}) {
  const [state, run, busy] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  const sending = useRef(false);
  useEffect(() => { if (!busy) sending.current = false; }, [busy, state]);
  const toast = useToast();
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    if (state.ok) { if (!quiet) toast(state.ok); if (clear) form.current?.reset(); done.current?.(); }
  }, [state, quiet, clear, toast]);
  return (
    <form ref={form} action={run} className={className} onSubmit={(e) => {
      e.preventDefault();
      if (sending.current) return; // a double click arrives before the button has had time to switch off
      sending.current = true;
      const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
      startTransition(() => run(data));
    }}>
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      {state.error && <FormError>{state.error}</FormError>}
      {quiet && state.ok && <p role="status" className="rounded-lg border border-lime/40 bg-lime/5 px-3 py-2.5">{state.ok}</p>}
    </form>
  );
}
export const FormError = ({ children }: { children: ReactNode }) => <p role="alert" className="w-full basis-full rounded-lg border border-down/40 bg-down/10 px-3 py-2.5">{children}</p>;

// Opens a dialog that says what will happen before anything does. Its form is renewed first, so that keyboard focus lands inside and stays.
export function ConfirmButton({ action, hidden, title, body, confirm, label, className = 'btn-plain', danger, children, ariaLabel }: {
  action: Action; hidden?: Record<string, string>; title: string; body?: ReactNode; confirm: string; label: ReactNode; className?: string; danger?: boolean; children?: ReactNode; ariaLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState(0);
  const title_id = useId();
  return (
    <>
      <button type="button" className={`btn ${className}`} aria-label={ariaLabel} onClick={() => { flushSync(() => setRound((r) => r + 1)); dialog.current?.showModal(); }}>{label}</button>
      <dialog ref={dialog} className="dialog" aria-labelledby={title_id} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
        <div className="p-5 sm:p-6">
          <h2 id={title_id} className="text-2xl">{title}</h2>
          {body && <div className="mt-2 text-soft">{body}</div>}
          <ActionForm key={round} action={action} hidden={hidden} className="mt-5 grid gap-4" onDone={() => dialog.current?.close()}>
            {children}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-quiet" onClick={() => dialog.current?.close()}>Cancel</button>
              <Submit className={danger ? 'btn-danger' : 'btn-primary'}>{confirm}</Submit>
            </div>
          </ActionForm>
        </div>
      </dialog>
    </>
  );
}

export function Field({ label, hint, children, className = '' }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-sm text-mute">{hint}</span>}
    </label>
  );
}
export function Toggle({ name, label, hint, defaultChecked }: { name: string; label: string; hint?: string; defaultChecked?: boolean }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
      <span className="relative mt-0.5 h-6 w-10 shrink-0 rounded-full bg-edge transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-ink after:transition-transform peer-checked:bg-lime peer-checked:after:translate-x-4 peer-checked:after:bg-bg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lime" />
      <span><span className="block font-medium">{label}</span>{hint && <span className="mt-0.5 block text-sm text-mute">{hint}</span>}</span>
    </label>
  );
}
export function CopyButton({ value, label = 'Copy', className = 'btn-plain btn-sm' }: { value: string; label?: string; className?: string }) {
  const toast = useToast();
  return <button type="button" className={`btn ${className}`} onClick={async () => {
    try { await navigator.clipboard.writeText(value); toast('Copied'); } catch { toast(`Copy this: ${value}`, true); }
  }}>{label}</button>;
}
export function ShareButton({ url, title }: { url: string; title: string }) {
  const toast = useToast();
  return <button type="button" className="btn btn-primary" onClick={async () => {
    if (navigator.share) { try { await navigator.share({ url, title }); } catch { /* closed by the user */ } return; }
    try { await navigator.clipboard.writeText(url); toast('Invitation link copied'); } catch { toast(`Copy this: ${url}`, true); }
  }}>Share invitation link</button>;
}
