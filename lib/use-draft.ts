'use client';

import { useCallback, useEffect, useRef } from 'react';

const PREFIX = 'ffl-draft:';

// Keeps a half-filled form in this browser tab, so a refresh or a wrong tap does not lose it.
// It never leaves the device, and goes when the form is sent, the tab closes or someone logs in.
export function useDraft<T>(key: string, value: T, restore: (saved: T) => void) {
  const first = useRef(JSON.stringify(value));
  const apply = useRef(restore);
  const ready = useRef(false);
  const text = JSON.stringify(value);
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(PREFIX + key);
      if (saved && saved !== first.current) apply.current(JSON.parse(saved) as T);
    } catch { /* storage is off: the form simply works without drafts */ }
  }, [key]);
  useEffect(() => {
    if (!ready.current) { ready.current = true; return; }
    try { if (text === first.current) sessionStorage.removeItem(PREFIX + key); else sessionStorage.setItem(PREFIX + key, text); } catch { /* as above */ }
  }, [key, text]);
  return useCallback(() => { try { sessionStorage.removeItem(PREFIX + key); } catch { /* as above */ } }, [key]);
}

export function clearDrafts() {
  try { for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX)) sessionStorage.removeItem(k); } catch { /* as above */ }
}
