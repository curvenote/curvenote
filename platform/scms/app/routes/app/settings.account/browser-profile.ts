import { useSyncExternalStore } from 'react';

/*
 * A preview of email confirmation, switched off (`EMAIL_CONFIRMATION` in `EmailAddress.tsx`).
 *
 * Kept in this browser only (localStorage, one entry per user): `confirmed`, `codeSentAt` and
 * `code` don't reach the server or other devices.
 */

export interface BrowserProfile {
  /** The address that was confirmed: confirming one doesn't confirm a later one. */
  confirmed?: string;
  codeSentAt?: string;
  code?: string;
}

const EMPTY: BrowserProfile = {};
const EVENT = 'scms-browser-profile';
const key = (userId: string) => `scms-profile:${userId}`;

let cache: { raw: string | null; value: BrowserProfile } = { raw: null, value: EMPTY };

function read(userId: string): BrowserProfile {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key(userId));
  } catch {
    // Storage blocked: start from nothing.
  }
  if (raw === cache.raw) return cache.value;
  let value = EMPTY;
  try {
    if (raw) value = { ...EMPTY, ...(JSON.parse(raw) as BrowserProfile) };
  } catch {
    // Unreadable: start from nothing.
  }
  cache = { raw, value };
  return value;
}

export function updateBrowserProfile(userId: string, patch: Partial<BrowserProfile>) {
  const next = { ...read(userId), ...patch };
  try {
    localStorage.setItem(key(userId), JSON.stringify(next));
  } catch {
    // Storage blocked: nothing is kept.
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

/** The user's profile parts kept in the browser; empty on the server and the first render. */
export function useBrowserProfile(userId: string): BrowserProfile {
  return useSyncExternalStore(
    subscribe,
    () => read(userId),
    () => EMPTY,
  );
}

/** Makes a 6-digit code for the preview. No email goes out; the dialog shows the code. */
export function sendFakeCode(userId: string) {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  updateBrowserProfile(userId, { code, codeSentAt: new Date().toISOString() });
  return code;
}
