/* eslint-disable import/no-extraneous-dependencies */
/**
 * Task C: a job-token request is never answered as the anonymous principal.
 *
 * A context that carries a job principal (a verified job token) has no user. The user-scope
 * helpers take a user, and decide for no user as the anonymous principal under
 * `api.authzEnforce.*: scopes`; given `ctx.user` from a job-token context they would answer from the
 * ANON role's scopes. `userForScopeRules(ctx)` is the one way a helper that takes a context reads
 * the user for its user rules: it refuses (403) a context that carries a job principal, so those
 * rules never run for one, in bypass or scopes mode. The helpers that take a context and have user
 * rules read the user through it (or through `carriesJobPrincipal`), after deciding a job token by
 * its grants. Under the default flags no answer changes: they already branch on the job first.
 *
 * Contexts here are plain objects shaped as `Context` is; no real `Context` is given a principal.
 */
import { afterEach, describe, expect, test } from 'vitest';
import {
  carriesJobPrincipal,
  userForScopeRules,
  userHasScope,
} from '../../src/backend/scopes.helpers.server.js';
import { setAuthzEnforceForTests } from '../../src/backend/authz/shadow.server.js';
import type { JobPrincipal } from '../../src/backend/authz/types.js';

const PRINCIPAL: JobPrincipal = {
  kind: 'job',
  jobId: 'job-1',
  jobType: 'TEST_JOB',
  onBehalfOf: 'user-1',
  client: 'test-worker',
  jti: 'jti-1',
  grants: [],
};

const jobContext = () => ({
  user: undefined,
  $jobPrincipal: PRINCIPAL,
  authorized: { job: true },
});

function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('expected a throw');
}

afterEach(() => {
  setAuthzEnforceForTests(null);
});

describe('C: a job principal is never the anonymous principal', () => {
  test('carriesJobPrincipal: a job principal, or a context marked as a job token', () => {
    expect(carriesJobPrincipal(jobContext())).toBe(true);
    expect(carriesJobPrincipal({ $jobPrincipal: PRINCIPAL, authorized: { job: false } })).toBe(
      true,
    );
    expect(carriesJobPrincipal({ authorized: { job: true } })).toBe(true);
    expect(carriesJobPrincipal({ user: undefined, authorized: { job: false } })).toBe(false);
    expect(carriesJobPrincipal({ user: { id: 'u' }, authorized: { job: false } })).toBe(false);
  });

  test('userForScopeRules refuses a job-token context (403) in every mode', () => {
    const scopes = { work: 'scopes', site: 'scopes', general: 'scopes' } as const;
    for (const modes of [null, scopes]) {
      setAuthzEnforceForTests(modes);
      const err = thrown(() => userForScopeRules(jobContext()));
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(403);
    }
  });

  test("userForScopeRules gives any other context's user, or undefined when signed out", () => {
    const user = { id: 'user-1' };
    expect(userForScopeRules({ user, authorized: { job: false } })).toBe(user);
    expect(userForScopeRules({ user: undefined, authorized: { job: false } })).toBeUndefined();
  });

  test('so a scopes-mode check reached through it never answers a job token from the ANON role', () => {
    setAuthzEnforceForTests({ work: 'scopes', site: 'scopes', general: 'scopes' });
    const err = thrown(() => userHasScope(userForScopeRules(jobContext()) as any, 'site:read'));
    expect((err as Response).status).toBe(403);
  });
});
