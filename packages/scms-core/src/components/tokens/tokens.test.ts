/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXPIRY,
  EXPIRIES,
  EXPIRY_VALUES,
  errorMessage,
  expiresAt,
  normalizeName,
  relative,
  relativeCell,
  statusOf,
  type Token,
} from './tokens.js';

const DAY = 24 * 3600 * 1000;
const NOW = Date.parse('2026-06-15T12:00:00.000Z');

function token(date_expires: string | null): Token {
  return {
    id: 't1',
    description: 'CI',
    date_created: '2026-01-01T00:00:00.000Z',
    date_expires,
    last_used: null,
  };
}

const at = (offset: number) => new Date(NOW + offset).toISOString();

describe('EXPIRIES', () => {
  it('offers the default and no test-only expiries', () => {
    expect(EXPIRY_VALUES).toContain(DEFAULT_EXPIRY);
    expect(EXPIRY_VALUES).not.toContain('FIVE_MINUTES');
    expect(EXPIRY_VALUES).toEqual(EXPIRIES.map((e) => e.value));
  });
});

describe('expiresAt', () => {
  it('adds the expiry in days', () => {
    expect(expiresAt('ONE_DAY', NOW)?.getTime()).toBe(NOW + DAY);
    expect(expiresAt('NINETY_DAYS', NOW)?.getTime()).toBe(NOW + 90 * DAY);
    expect(expiresAt('ONE_YEAR', NOW)?.getTime()).toBe(NOW + 365 * DAY);
  });

  it('is null for a token that never expires', () => {
    expect(expiresAt('NEVER', NOW)).toBeNull();
  });
});

describe('statusOf', () => {
  it('is active without an expiry', () => {
    expect(statusOf(token(null), NOW)).toBe('active');
  });

  it('is active more than a week out', () => {
    expect(statusOf(token(at(8 * DAY)), NOW)).toBe('active');
  });

  it('is expiring within a week', () => {
    expect(statusOf(token(at(7 * DAY)), NOW)).toBe('expiring');
    expect(statusOf(token(at(1000)), NOW)).toBe('expiring');
  });

  it('is expired at and after its date', () => {
    expect(statusOf(token(at(0)), NOW)).toBe('expired');
    expect(statusOf(token(at(-DAY)), NOW)).toBe('expired');
  });
});

describe('normalizeName', () => {
  it('ignores case, whitespace and Unicode forms', () => {
    expect(normalizeName('GitHub Actions')).toBe(normalizeName('github  actions'));
    expect(normalizeName(' CI\tdeploy ')).toBe('cideploy');
    expect(normalizeName('ｃｉ')).toBe('ci');
    expect(normalizeName('Café')).toBe(normalizeName('Café'));
  });

  it('keeps different names apart', () => {
    expect(normalizeName('CI')).not.toBe(normalizeName('CLI'));
  });
});

describe('relative', () => {
  it('uses the largest unit that fits', () => {
    expect(relative(at(-3 * 3600 * 1000), NOW)).toBe('3 hours ago');
    expect(relative(at(-DAY), NOW)).toBe('yesterday');
    expect(relative(at(5 * DAY), NOW)).toBe('in 5 days');
    expect(relative(at(-14 * DAY), NOW)).toBe('2 weeks ago');
    expect(relative(at(400 * DAY), NOW)).toBe('next year');
  });

  it('says "just now" under a minute ago', () => {
    expect(relative(at(-20 * 1000), NOW)).toBe('just now');
    expect(relative(at(20 * 1000), NOW)).toBe('in under a minute');
  });

  it('capitalizes for a cell', () => {
    expect(relativeCell(at(-DAY), NOW)).toBe('Yesterday');
  });
});

describe('errorMessage', () => {
  it('prefers the first validation issue', () => {
    expect(
      errorMessage({
        type: 'general',
        message: '[description]: Give the token a name.',
        details: { issues: [{ message: 'Give the token a name.' }] },
      }),
    ).toBe('Give the token a name.');
  });

  it('falls back to the message', () => {
    expect(errorMessage({ type: 'general', message: 'You already have a token' })).toBe(
      'You already have a token',
    );
    expect(errorMessage({ message: 'Oops', details: {} })).toBe('Oops');
  });
});
