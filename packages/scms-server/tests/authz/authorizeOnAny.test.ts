/* eslint-disable import/no-extraneous-dependencies */
/**
 * `authorizeOnAny(principal, scope, kind)` is true when the principal
 * holds `scope` on some resource of `kind`. For the stage route, whose request names no
 * destination.
 */
import { describe, expect, test } from 'vitest';
import { SCOPE_ALIASES } from '@curvenote/scms-core/server';
import { authorizeOnAny, decide } from '../../src/backend/authz/authorize.js';
import { authorizeOnAny as fromIndex } from '../../src/backend/authz/index.js';
import type { Grant, Principal } from '../../src/backend/authz/types.js';

function job(grants: Grant[]): Principal {
  return {
    kind: 'job',
    jobId: 'job-1',
    jobType: 'TEST_JOB',
    onBehalfOf: 'user-1',
    client: 'test-worker',
    jti: 'jti-1',
    grants,
  };
}

const STAGE = 'machine:uploads:stage';
const upload: Grant = {
  scope: STAGE,
  resource: { kind: 'upload', cdn: 'cdn-1', keyPrefix: 'works/v1/' },
  via: 'token',
};

describe('authorizeOnAny', () => {
  test('is exported from the authz index', () => {
    expect(fromIndex).toBe(authorizeOnAny);
  });

  test('true when any grant of the kind carries the scope', () => {
    const principal = job([
      { scope: 'job:update', resource: { kind: 'job', id: 'job-1' } },
      upload,
    ]);
    expect(authorizeOnAny(principal, STAGE, 'upload')).toBe(true);
  });

  test('false for another scope', () => {
    expect(authorizeOnAny(job([upload]), 'machine:uploads:commit', 'upload')).toBe(false);
  });

  test('false for a grant of another kind', () => {
    const principal = job([{ scope: STAGE, resource: { kind: 'work_version', id: 'v1' } }]);
    expect(authorizeOnAny(principal, STAGE, 'upload')).toBe(false);
  });

  test('an all grant counts', () => {
    const principal: Principal = {
      kind: 'user',
      userId: 'user-1',
      grants: [{ scope: STAGE, resource: { kind: 'all' }, via: 'system_role' }],
    };
    expect(authorizeOnAny(principal, STAGE, 'upload')).toBe(true);
  });

  test('false with no grants', () => {
    expect(authorizeOnAny(job([]), STAGE, 'upload')).toBe(false);
    expect(authorizeOnAny({ kind: 'anonymous', grants: [] }, STAGE, 'upload')).toBe(false);
  });
});

// Task C: authorizeOnAny compares scope names as decide does, canonically: a legacy
// name in SCOPE_ALIASES and its ext: name are one scope. Harmless today (machine scopes have no
// aliases), so the two answers never differ.
describe('authorizeOnAny compares canonical scope names, as decide does', () => {
  const [legacy, canonical] = Object.entries(SCOPE_ALIASES)[0];
  const holding = (scope: string): Principal => ({
    kind: 'user',
    userId: 'user-1',
    grants: [{ scope, resource: { kind: 'site', id: 'site-1' }, via: 'site_role' }],
  });

  test('a grant under the legacy name answers for the canonical one, and the reverse', () => {
    expect(authorizeOnAny(holding(legacy), canonical, 'site')).toBe(true);
    expect(authorizeOnAny(holding(canonical), legacy, 'site')).toBe(true);
  });

  test('agrees with decide on the resource the grant names', () => {
    for (const [held, asked] of [
      [legacy, canonical],
      [canonical, legacy],
      [canonical, canonical],
      [legacy, 'site:read'],
    ]) {
      expect(authorizeOnAny(holding(held), asked, 'site')).toBe(
        decide(holding(held), asked, { kind: 'site', id: 'site-1' }).allowed,
      );
    }
  });
});
