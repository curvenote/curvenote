/**
 * The in-process runner rethrows a transient handler error (so the queue
 * redelivers) and fails the job on any other. A credential refusal (`JobCredentialRefused`) or
 * missing machine token keys (`MachineTokensNotConfigured`) never gets better on a retry, so it is
 * never transient: classified by its type, never by its message (a refusal's message names job and
 * work UUIDs, about 3% of which hold `429` or `503`). Nor is any other error whose message names such
 * a UUID: a status counts only as a number of its own.
 */
import { describe, expect, test } from 'vitest';
import {
  JobCredentialRefused,
  isNeverTransientJobError,
  isTransientJobError,
} from '../../src/backend/jobs/index.js';
import { MachineTokensNotConfigured } from '../../src/backend/machine-tokens/index.js';

const UUID_WITH_429 = '0190c3a4-4290-7000-8503-000000000429';

describe('isTransientJobError', () => {
  test('a JobCredentialRefused whose message holds 429 or 503 is not transient', () => {
    for (const reason of ['delegation', 'job_mismatch', 'invoker_inactive'] as const) {
      const refusal = new JobCredentialRefused(reason, `Job ${UUID_WITH_429}: refused (503)`);
      expect(isTransientJobError(refusal), reason).toBe(false);
      expect(isNeverTransientJobError(refusal), reason).toBe(true);
    }
  });

  test('MachineTokensNotConfigured is not transient', () => {
    const error = new MachineTokensNotConfigured();
    expect(isTransientJobError(error)).toBe(false);
    expect(isNeverTransientJobError(error)).toBe(true);
  });

  test('the same errors are told apart by name too (another copy of the class)', () => {
    const copy = Object.assign(new Error(`Job ${UUID_WITH_429}`), { name: 'JobCredentialRefused' });
    expect(isTransientJobError(copy)).toBe(false);
  });

  test('network errors, 503 and 429 elsewhere stay transient, as before', () => {
    for (const message of [
      'connect ECONNREFUSED 127.0.0.1:5432',
      'ETIMEDOUT',
      'upstream 503',
      'HTTP 429',
    ]) {
      expect(isTransientJobError(new Error(message)), message).toBe(true);
      expect(isTransientJobError(message), message).toBe(true);
    }
  });

  test('a 503 or 429 status as a word of its own stays transient', () => {
    for (const message of ['503 Service Unavailable', 'status=429', 'Request failed (503)']) {
      expect(isTransientJobError(new Error(message)), message).toBe(true);
    }
  });

  test('digits 503 or 429 inside a UUID are not a status', () => {
    for (const message of [
      // a version id that happens to hold 503
      'Submission version 0190c3a4-5036-7000-8000-000000000000 was sent to https://other-receiver.example, not http://localhost:3031',
      `Job ${UUID_WITH_429} has no payload`,
      'Work 0190c3a4-0503-7000-8000-000000000000 not found',
    ]) {
      expect(isTransientJobError(new Error(message)), message).toBe(false);
      expect(isTransientJobError(message), message).toBe(false);
    }
  });

  test('anything else is not transient, as before', () => {
    expect(isTransientJobError(new Error('Handler failed'))).toBe(false);
    expect(isTransientJobError(new Response(null, { status: 503 }))).toBe(false);
  });
});
