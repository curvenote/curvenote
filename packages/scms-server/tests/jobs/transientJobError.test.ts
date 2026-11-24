/**
 * The in-process runner rethrows a transient handler error (so the queue
 * redelivers) and fails the job on any other. A credential refusal (`JobCredentialRefused`) or
 * missing machine token keys (`MachineTokensNotConfigured`) never gets better on a retry, so it is
 * never transient: classified by its type, never by its message (a refusal's message names job and
 * work UUIDs, about 3% of which hold `429` or `503`).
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

  test('anything else is not transient, as before', () => {
    expect(isTransientJobError(new Error('Handler failed'))).toBe(false);
    expect(isTransientJobError(new Response(null, { status: 503 }))).toBe(false);
  });
});
