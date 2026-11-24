/* eslint-disable import/no-extraneous-dependencies */
/**
 * Scope aliases (`SCOPE_ALIASES` in `@curvenote/scms-core`, legacy name → canonical
 * `ext:` name).
 *
 * A check for either name passes for a holder of either name, because the scope being checked and
 * the scopes a user holds are both made canonical. The scope helpers and `authorize` agree, so the
 * shadow records nothing. The aliases are read from the table, so no extension is named here.
 *
 * `getUserScopesSet` is the flat list routes and the browser compare by string (the dashboard's
 * task scopes, the app config's navigation item scopes, `clientCheckSiteScopes`): it holds the
 * canonical name and, while the alias table lists it, the legacy name too, so a flat check for
 * either name keeps today's answer.
 */
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { SCOPE_ALIASES } from '@curvenote/scms-core/server';
import {
  noteAuthzRequest,
  setAuthzShadowSink,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import { anonymousPrincipal, principalForUser } from '../../src/backend/authz/principal.server.js';
import { authorize } from '../../src/backend/authz/authorize.js';
import {
  customRoleScopes,
  effectiveSystemScopes,
} from '../../src/backend/authz/systemScopes.server.js';
import {
  getUserScopesSet,
  userHasScope,
  userHasScopes,
} from '../../src/backend/scopes.helpers.server.js';
import { makeUser, testConfig, users, TEST_IDS } from '../../src/testing/index.js';

const ALIASES = Object.entries(SCOPE_ALIASES);
const PLATFORM = { kind: 'platform' } as const;

let records: AuthzShadowRecord[] = [];

/** As `Context`'s user setter does: notes the user for a request with the shadow on. */
function seen<T extends object>(user: T): T {
  noteAuthzRequest(
    user,
    new Request(`${TEST_IDS.origin}/`),
    testConfig({ api: { authzShadow: 'log' } }),
  );
  return user;
}

beforeEach(() => {
  records = [];
  setAuthzShadowSink((record) => records.push(record));
});

afterEach(() => {
  setAuthzShadowSink(null);
});

describe('scope aliases', () => {
  test('the alias table is not empty', () => {
    expect(ALIASES.length).toBeGreaterThan(0);
  });

  test.each(ALIASES)('a custom role holding %s passes userHasScope(%s)', (legacy, canonical) => {
    expect(userHasScope(users.customRole([legacy]), canonical)).toBe(true);
  });

  test.each(ALIASES)(
    'a custom role holding %s (legacy) is passed by a custom role holding the canonical %s',
    (legacy, canonical) => {
      expect(userHasScope(users.customRole([canonical]), legacy)).toBe(true);
      expect(userHasScopes(users.customRole([canonical]), [legacy, canonical])).toBe(true);
    },
  );

  test.each(ALIASES)('a user holding neither %s nor %s passes neither', (legacy, canonical) => {
    expect(userHasScope(users.user(), legacy)).toBe(false);
    expect(userHasScope(users.user(), canonical)).toBe(false);
  });

  test('authorize agrees for both names: no shadow record', () => {
    for (const [legacy, canonical] of ALIASES) {
      for (const held of [legacy, canonical]) {
        const user = seen(users.customRole([held]));
        for (const asked of [legacy, canonical]) {
          expect(userHasScope(user, asked)).toBe(true);
          expect(authorize(principalForUser(user), asked, PLATFORM)).toBe(true);
        }
      }
      // and both refuse alike for a user holding neither
      userHasScope(seen(users.user()), legacy);
      userHasScope(seen(users.user()), canonical);
    }
    expect(records).toEqual([]);
  });

  test('getUserScopesSet holds the canonical name, and the legacy name while it is aliased', () => {
    for (const [legacy, canonical] of ALIASES) {
      for (const held of [legacy, canonical]) {
        const set = getUserScopesSet(users.customRole([held]));
        expect(set.has(canonical), `${held} → ${canonical}`).toBe(true);
        expect(set.has(legacy), `${held} → ${legacy}`).toBe(true);
      }
    }
    // a scope with no alias is listed once, as it is
    expect([...getUserScopesSet(users.customRole(['ext:test-site:feature']))]).toContain(
      'ext:test-site:feature',
    );
  });

  test('effectiveSystemScopes and customRoleScopes return canonical names, once each', () => {
    for (const [legacy, canonical] of ALIASES) {
      const user = makeUser({
        system_role: SystemRole.USER,
        system_scopes: [legacy, canonical, 'work:list'],
        custom_roles: [{ name: 'custom', scopes: [legacy, canonical] }],
      });
      expect(effectiveSystemScopes(user)).toEqual([canonical, 'work:list']);
      expect(customRoleScopes(user)).toEqual([canonical]);
    }
  });

  test('a SystemRoleScope row with a legacy name gives an all grant of the canonical name', () => {
    for (const [legacy, canonical] of ALIASES) {
      const user = makeUser({ system_role: SystemRole.USER, system_scopes: [legacy] });
      expect(principalForUser(user).grants).toContainEqual({
        scope: canonical,
        resource: { kind: 'all' },
        via: 'system_role',
      });
      expect(authorize(principalForUser(user), legacy, PLATFORM)).toBe(true);
    }
  });

  test('an anonymous principal whose ANON scopes hold a legacy name is allowed the canonical name', () => {
    for (const [legacy, canonical] of ALIASES) {
      expect(authorize(anonymousPrincipal([legacy]), canonical, PLATFORM)).toBe(true);
      expect(authorize(anonymousPrincipal([canonical]), legacy, PLATFORM)).toBe(true);
    }
  });
});
