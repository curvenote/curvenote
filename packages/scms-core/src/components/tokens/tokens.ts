/**
 * What the token page knows about a token: its expiry choices, its name rules, its status, and
 * its dates in words. The action validates against the same choices and rules, so this runs on
 * the server and in the browser.
 */

import type { FormError } from '../../backend/types.js';

/** A token as the loader and action send it: dates are ISO strings, formatted in the browser. */
export type Token = {
  id: string;
  description: string;
  date_created: string;
  date_expires: string | null;
  last_used: string | null;
};

/** A token row as the database has it, put in the shape the pages send. */
export function toToken(dbo: {
  id: string;
  description: string;
  date_created: string;
  date_expires: string | null;
  date_last_used: string | null;
}): Token {
  return {
    id: dbo.id,
    description: dbo.description,
    date_created: dbo.date_created,
    date_expires: dbo.date_expires,
    last_used: dbo.date_last_used,
  };
}

/** What creating a token answers: the token with its secret, or why it wasn't made. */
export type CreateTokenResponse = { error: FormError } | (Token & { token: string });

/** What revoking or deleting tokens answers: how many went, or why none did. */
export type DeleteTokensResponse = { count: number } | { error: FormError };

/** The expiries a token can have, in the order the select shows. */
export const EXPIRIES = [
  { value: 'ONE_DAY', label: '1 day', days: 1 },
  { value: 'SEVEN_DAYS', label: '7 days', days: 7 },
  { value: 'THIRTY_DAYS', label: '30 days', days: 30 },
  { value: 'NINETY_DAYS', label: '90 days', days: 90 },
  { value: 'ONE_YEAR', label: '1 year', days: 365 },
  { value: 'NEVER', label: 'No expiration', days: null },
] as const;

export type Expiry = (typeof EXPIRIES)[number]['value'];
export const DEFAULT_EXPIRY: Expiry = 'NINETY_DAYS';
export const NAME_MAX = 150;

const DAY = 24 * 3600 * 1000;

export const EXPIRY_VALUES = EXPIRIES.map((e) => e.value);

export function expiresAt(expiry: Expiry, from = Date.now()): Date | null {
  const days = EXPIRIES.find((e) => e.value === expiry)?.days ?? null;
  return days === null ? null : new Date(from + days * DAY);
}

export type Status = 'active' | 'expiring' | 'expired';

/** Expiring within a week is "expiring"; past its date, "expired". */
export function statusOf(token: Token, now = Date.now()): Status {
  if (!token.date_expires) return 'active';
  const left = new Date(token.date_expires).getTime() - now;
  if (left <= 0) return 'expired';
  return left <= 7 * DAY ? 'expiring' : 'active';
}

/** A name as compared for duplicates: Unicode-normalized, case-folded, with no whitespace. */
export function normalizeName(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
}

/** What to tell the person about a failed action: the first validation issue, if there is one. */
export function errorMessage(error: FormError) {
  const issues: { message?: string }[] | undefined = error.details?.issues;
  return issues?.[0]?.message ?? error.message;
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });
const relativeFormat = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });

export const formatDay = (iso: string | Date) => dateFormat.format(new Date(iso));
export const formatTime = (iso: string | Date) => timeFormat.format(new Date(iso));

/** "3 hours ago", "yesterday", "in 5 days": the largest unit that fits. */
export function relative(iso: string, now = Date.now()) {
  const seconds = (new Date(iso).getTime() - now) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * 86400],
    ['month', 30 * 86400],
    ['week', 7 * 86400],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relativeFormat.format(Math.round(seconds / size), unit);
  }
  return seconds < 0 ? 'just now' : 'in under a minute';
}

/** The same, capitalized to start a cell: "yesterday" → "Yesterday". */
export function relativeCell(iso: string, now?: number) {
  const s = relative(iso, now);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Copy text, falling back to a hidden text area where the Clipboard API isn't allowed. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) throw new Error('Copy was blocked by the browser');
  }
}
