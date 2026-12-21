/* eslint-disable import/no-extraneous-dependencies */
/**
 * Every persona × every site, work and platform check through the three helpers, with
 * the shadow on. Every disagreement has a reason; none is `unexplained`. Only the system
 * admin bypass and the service account (which holds `system:admin`) disagree.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { flattenScopeTree, system } from '@curvenote/scms-core/server';
import { NOT_FOR_ADMIN_PREFIXES, NOT_FOR_ADMIN_SCOPES } from '../../src/backend/adminScopes.js';
import {
  noteAuthzRequest,
  setAuthzShadowSink,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import {
  PERSONAS,
  testConfig,
  TEST_IDS,
  users,
  type FixtureUser,
} from '../../src/testing/index.js';
import { matrixChecks } from './matrixChecks.js';

const records: { persona: string; record: AuthzShadowRecord }[] = [];
let current = '';

const capture = (record: AuthzShadowRecord) => records.push({ persona: current, record });

beforeAll(() => {
  noteAuthzRequest(
    undefined,
    new Request(`${TEST_IDS.origin}/`),
    testConfig({ api: { authzShadow: 'log' } }),
  );
  const checks = matrixChecks();
  for (const persona of PERSONAS) {
    current = persona.name;
    const user = persona.make();
    // As Context's user setter does: the shadow runs only for a user a request noted.
    if (user) {
      noteAuthzRequest(
        user,
        new Request(`${TEST_IDS.origin}/`),
        testConfig({ api: { authzShadow: 'log' } }),
      );
    }
    for (const check of checks) {
      // A fresh sink per check forgets the dedupe window, so every disagreeing check is counted
      // (two by-name checks for sites the user has no role on are otherwise the same record).
      setAuthzShadowSink(capture);
      check.run(user);
    }
  }
});

afterAll(() => {
  setAuthzShadowSink(null);
  noteAuthzRequest(
    undefined,
    new Request(`${TEST_IDS.origin}/`),
    testConfig({ api: { authzShadow: 'off' } }),
  );
});

describe('shadow matrix', () => {
  test('no record is unexplained', () => {
    const unexplained = records
      .filter(({ record }) => record.reason === 'unexplained')
      .map(
        ({ persona, record }) =>
          `${persona} ${record.helper} ${record.scope} ${record.resource.kind}:${record.resource.id ?? ''}`,
      );
    expect(unexplained).toEqual([]);
  });

  test('the count of each reason per persona', () => {
    const counts: Record<string, Record<string, number>> = {};
    for (const { persona, record } of records) {
      counts[persona] ??= {};
      counts[persona][record.reason] = (counts[persona][record.reason] ?? 0) + 1;
    }
    // System admin and service account: every site check (53 scopes × 2 sites × 2 helpers), every
    // work check (15 × 2) and every platform check but system:admin itself (59 − 1). The
    // platform checks include 24 system scopes, app:editor:feature and app:analytics:exclude
    // (→ 300). The compute scopes add two site scopes (2 × 2 sites
    // × 2 helpers) and two system scopes (→ 310), Peers two more (→ 312) and Database one (→ 313).
    expect(counts).toMatchInlineSnapshot(`
      {
        "service-account": {
          "service_account": 313,
        },
        "system-admin": {
          "admin_bypass": 313,
        },
      }
    `);
  });

  test('every record is legacy true, authorize false: the bypass, nothing else', () => {
    expect(records.length).toBeGreaterThan(0);
    expect(records.every(({ record }) => record.legacy && !record.authorize)).toBe(true);
  });
});

/** Every disagreement the matrix's checks record for one user, each check counted. */
function recordsFor(user: FixtureUser): AuthzShadowRecord[] {
  const found: AuthzShadowRecord[] = [];
  noteAuthzRequest(
    user,
    new Request(`${TEST_IDS.origin}/`),
    testConfig({ api: { authzShadow: 'log' } }),
  );
  for (const check of matrixChecks()) {
    setAuthzShadowSink((record) => found.push(record));
    check.run(user);
  }
  setAuthzShadowSink(null);
  return found;
}

const notForAdmins = (scope: string) =>
  Object.prototype.hasOwnProperty.call(NOT_FOR_ADMIN_SCOPES, scope) ||
  NOT_FOR_ADMIN_PREFIXES.some((prefix) => scope.startsWith(prefix));

describe('the explicit ADMIN list agrees with the bypass', () => {
  test('users.explicitAdmin(): only admin_bypass records, each for a scope not for admins', () => {
    const records = recordsFor(users.explicitAdmin());
    expect(records.every((record) => record.reason === 'admin_bypass')).toBe(true);
    expect(records.filter((record) => !notForAdmins(record.scope))).toEqual([]);
    // the matrix checks the two opt-out scopes without ignoreSystemAdmin, as no route does
    expect(Array.from(new Set(records.map((record) => record.scope))).sort()).toEqual([
      'app:works:metadata-extract',
      'app:works:web-article-generation',
    ]);
  });

  const granular = flattenScopeTree(system).filter((scope) => scope !== system.admin);

  test.each(granular)(
    'users.systemAdminWithout(%s): the explicit admin records, plus one admin_bypass for it',
    (scope) => {
      const key = (r: AuthzShadowRecord) => `${r.reason} ${r.scope} ${r.resource.kind}`;
      const expected = recordsFor(users.explicitAdmin()).map(key);
      const records = recordsFor(users.systemAdminWithout(scope)).map(key);
      expect(records.sort()).toEqual([...expected, `admin_bypass ${scope} platform`].sort());
    },
  );
});
