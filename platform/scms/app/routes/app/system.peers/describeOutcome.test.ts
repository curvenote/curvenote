/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import type { PingOutcome } from '@curvenote/scms-peer';
import { describeOutcome, isActionError } from './describeOutcome';

describe('describeOutcome', () => {
  const host = 'receiver.example';

  const cases: [PingOutcome, string][] = [
    [{ ok: true }, 'Connected'],
    [
      { ok: false, reason: 'unknown-peer', status: 403 },
      "receiver.example doesn't know this SCMS yet",
    ],
    [
      { ok: false, reason: 'not-trusted', status: 401 },
      "receiver.example doesn't trust this SCMS yet (not added, or the keys don't match)",
    ],
    [
      { ok: false, reason: 'peer-not-active', status: 403 },
      "receiver.example hasn't activated this SCMS",
    ],
    [{ ok: false, reason: 'unreachable' }, 'Could not reach receiver.example'],
    [{ ok: false, reason: 'no-signing-key' }, 'This SCMS has no signing key'],
    [
      { ok: false, reason: 'not-configured', status: 503 },
      'receiver.example has no signing key yet',
    ],
    [
      { ok: false, reason: 'unexpected-response', status: 502 },
      'receiver.example answered HTTP 502',
    ],
    [
      { ok: false, reason: 'bad-signature', status: 401 },
      'receiver.example refused the connection (bad-signature)',
    ],
  ];

  it.each(cases)('%j', (outcome, words) => {
    expect(describeOutcome(outcome, host)).toBe(words);
  });
});

describe('isActionError', () => {
  it('recognizes the error shape an action returns on 400 and 404', () => {
    expect(isActionError({ error: { type: 'general', message: 'Peer not found' } })).toBe(true);
  });

  it('does not take a ping outcome for an error', () => {
    expect(isActionError({ ok: false, reason: 'unreachable' })).toBe(false);
    expect(isActionError({ ok: true })).toBe(false);
    expect(isActionError(undefined)).toBe(false);
  });
});
