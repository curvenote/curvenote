/* eslint-disable import/no-extraneous-dependencies */
/**
 * The anonymous principal.
 *
 * A request with no user is decided from the ANON system role's scopes (its `SystemRoleScope` row,
 * else the code default `[]`), read once per `ANON_SCOPES_TTL_MS` by `primeAnonScopes` and served
 * synchronously by `currentAnonScopes`, plus the site's virtual roles (`virtualSiteRoleGrants`):
 * PUBLIC on a non-private site, and for a signed-in user UNRESTRICTED on a non-restricted site, as
 * `addPublicSiteRoles` pushes them. Only the shadow reads them; no answer changes.
 */
import { SystemRole } from '@curvenote/scms-db';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { site as siteScopes } from '@curvenote/scms-core/server';

const db = vi.hoisted(() => ({
  anonRow: null as null | {
    role: string;
    scopes: unknown;
    date_created: string;
    date_modified: string;
  },
  fail: false,
  reads: 0,
}));

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    systemRoleScope: {
      findUnique: vi.fn(async ({ where }: { where: { role: string } }) => {
        db.reads += 1;
        if (db.fail) throw new Error('database is down');
        return where.role === 'ANON' ? db.anonRow : null;
      }),
    },
  })),
}));

import {
  ANON_SCOPES_TTL_MS,
  currentAnonScopes,
  invalidateAnonScopes,
  primeAnonScopes,
  resetAnonScopesCache,
} from '../../src/backend/authz/anonScopes.server.js';
import { virtualSiteRoleGrants } from '../../src/backend/authz/virtualRoles.js';
import { allowedSystemRoleScopes } from '../../src/backend/authz/systemScopes.server.js';
import {
  AUTHZ_SHADOW_TAG,
  noteAuthzRequest,
  setAuthzShadowSink,
  shadowCheck,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import { userHasScope } from '../../src/backend/scopes.helpers.server.js';
import { testConfig, TEST_IDS } from '../../src/testing/index.js';

function anonRow(scopes: unknown) {
  return {
    role: 'ANON',
    scopes,
    date_created: '2026-01-01T00:00:00.000Z',
    date_modified: '2026-01-01T00:00:00.000Z',
  };
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  db.anonRow = null;
  db.fail = false;
  db.reads = 0;
  resetAnonScopesCache();
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  resetAnonScopesCache();
  setAuthzShadowSink(null);
  vi.restoreAllMocks();
});

describe('primeAnonScopes and currentAnonScopes', () => {
  test('primeAnonScopes reads the ANON row once per TTL', async () => {
    expect(ANON_SCOPES_TTL_MS).toBe(60_000);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-14T12:00:00.000Z'));
    db.anonRow = anonRow(['app:analytics:track']);
    expect(currentAnonScopes()).toEqual([]);

    await primeAnonScopes();
    expect(db.reads).toBe(1);
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);

    vi.setSystemTime(new Date('2026-11-14T12:00:59.000Z'));
    await primeAnonScopes();
    expect(db.reads).toBe(1);

    // (not a site: or work: scope, which the ANON row never grants)
    db.anonRow = anonRow(['app:analytics:track', 'app:help:request']);
    vi.setSystemTime(new Date('2026-11-14T12:01:01.000Z'));
    await primeAnonScopes();
    expect(db.reads).toBe(2);
    expect(currentAnonScopes()).toEqual(['app:analytics:track', 'app:help:request']);
  });

  // A save of the ANON row at /app/system/roles is read by this process's next request
  test('invalidateAnonScopes makes the next prime read the row again, inside the TTL', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-14T12:00:00.000Z'));
    db.anonRow = anonRow(['app:analytics:track']);
    await primeAnonScopes();
    expect(db.reads).toBe(1);
    db.anonRow = anonRow(['app:help:request']);
    invalidateAnonScopes();
    // the last value is still served until the next prime reads the row
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);
    vi.setSystemTime(new Date('2026-11-14T12:00:01.000Z'));
    await primeAnonScopes();
    expect(db.reads).toBe(2);
    expect(currentAnonScopes()).toEqual(['app:help:request']);
  });

  test('a missing ANON row gives []', async () => {
    db.anonRow = null;
    await primeAnonScopes();
    expect(db.reads).toBe(1);
    expect(currentAnonScopes()).toEqual([]);
  });

  test('system:* in the ANON row is dropped', async () => {
    db.anonRow = anonRow(['system:admin', 'system:jobs:read', 'app:analytics:track']);
    await primeAnonScopes();
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);
  });

  test('machine:*, job:read and job:update in the ANON row are dropped, as from every system role', async () => {
    db.anonRow = anonRow([
      'machine:uploads:stage',
      'job:read',
      'job:update',
      'app:analytics:track',
    ]);
    await primeAnonScopes();
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);
  });

  // An anonymous caller never holds a site or work scope as an all grant (a raw site:read on
  // the ANON row would read every private site's works), so the ANON row's site: and work: scopes
  // are dropped when it is read, for the anonymous principal and for a user whose system role is ANON
  test('site: and work: scopes in the ANON row are dropped', async () => {
    db.anonRow = anonRow([
      'site:read',
      'site:submissions:read',
      'work:read',
      'app:analytics:track',
    ]);
    await primeAnonScopes();
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);
    expect(
      allowedSystemRoleScopes(SystemRole.ANON, ['site:read', 'work:list', 'app:analytics:track']),
    ).toEqual(['app:analytics:track']);
    // other system roles keep them
    expect(allowedSystemRoleScopes(SystemRole.USER, ['site:read', 'work:list'])).toEqual([
      'site:read',
      'work:list',
    ]);
  });

  test('a read error keeps the last value and never throws', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-14T12:00:00.000Z'));
    db.anonRow = anonRow(['app:analytics:track']);
    await primeAnonScopes();
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);

    db.fail = true;
    vi.setSystemTime(new Date('2026-11-14T12:01:01.000Z'));
    await expect(primeAnonScopes()).resolves.toBeUndefined();
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);
    vi.setSystemTime(new Date('2026-11-14T12:02:02.000Z'));
    await expect(primeAnonScopes()).resolves.toBeUndefined();
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);

    // one '[authz-shadow] error' line per process, never the scopes or the row
    const lines = errorSpy.mock.calls.filter((call: unknown[]) => call[0] === AUTHZ_SHADOW_TAG);
    expect(lines).toHaveLength(1);
    expect(lines[0][1]).toBe('error');
  });

  test('a read error before the first value gives []', async () => {
    db.fail = true;
    await expect(primeAnonScopes()).resolves.toBeUndefined();
    expect(currentAnonScopes()).toEqual([]);
  });

  test('currentAnonScopes returns a copy', async () => {
    db.anonRow = anonRow(['app:analytics:track']);
    await primeAnonScopes();
    currentAnonScopes().push('site:read');
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);
  });
});

describe('virtualSiteRoleGrants', () => {
  const publicSite = { id: 'site-public', private: false, restricted: false };
  const privateSite = { id: 'site-private', private: true, restricted: false };

  test('virtualSiteRoleGrants for an anonymous principal on a public, unrestricted site is PUBLIC only', () => {
    expect(virtualSiteRoleGrants(publicSite, 'anonymous')).toEqual([
      {
        scope: siteScopes.read,
        resource: { kind: 'site', id: 'site-public' },
        via: 'virtual_site_role',
      },
    ]);
  });

  test('virtualSiteRoleGrants for a user on a private, unrestricted site is UNRESTRICTED only', () => {
    const grants = virtualSiteRoleGrants(privateSite, 'user');
    expect(grants).toHaveLength(6);
    expect(grants.map((g) => g.scope).sort()).toEqual(
      [
        siteScopes.read,
        siteScopes.kinds.list,
        siteScopes.kinds.read,
        siteScopes.collections.list,
        siteScopes.collections.read,
        siteScopes.submissions.create,
      ].sort(),
    );
    for (const grant of grants) {
      expect(grant.resource).toEqual({ kind: 'site', id: 'site-private' });
      expect(grant.via).toBe('virtual_site_role');
    }
  });

  test('an anonymous principal gets nothing on a private site, and no UNRESTRICTED anywhere', () => {
    expect(virtualSiteRoleGrants(privateSite, 'anonymous')).toEqual([]);
    expect(virtualSiteRoleGrants({ ...privateSite, restricted: true }, 'user')).toEqual([]);
  });

  test('a user on a public, unrestricted site gets PUBLIC and UNRESTRICTED', () => {
    expect(virtualSiteRoleGrants(publicSite, 'user')).toHaveLength(7);
  });
});

/** As `withContext` does for a request with no user: notes the request with the shadow on. */
function anonymousRequest(): Request {
  const request = new Request(`${TEST_IDS.origin}/`);
  noteAuthzRequest(undefined, request, testConfig({ api: { authzShadow: 'log' } }));
  return request;
}

const analyticsNeed = () => ({
  scope: 'app:analytics:track',
  resource: { kind: 'platform' as const },
});

describe('the shadow and the anonymous principal', () => {
  test("the shadow's anonymous principal carries the cached ANON scopes", async () => {
    db.anonRow = anonRow(['app:analytics:track']);
    await primeAnonScopes();
    const records: AuthzShadowRecord[] = [];
    setAuthzShadowSink((record) => records.push(record));
    const request = anonymousRequest();

    shadowCheck('userHasScope', undefined, analyticsNeed, false, { request });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      helper: 'userHasScope',
      principal: 'anonymous',
      scope: 'app:analytics:track',
      legacy: false,
      authorize: true,
      reason: 'anon_role_grant',
    });
    expect(records[0]).not.toHaveProperty('user_id');
  });

  test('with the seed ANON row ([]) an anonymous check records nothing', async () => {
    db.anonRow = anonRow([]);
    await primeAnonScopes();
    const records: AuthzShadowRecord[] = [];
    setAuthzShadowSink((record) => records.push(record));
    const request = anonymousRequest();
    shadowCheck('userHasScope', undefined, analyticsNeed, false, { request });
    expect(records).toEqual([]);
  });

  test('a check with no user is shadowed only for a request withContext noted', async () => {
    db.anonRow = anonRow(['app:analytics:track']);
    await primeAnonScopes();
    const records: AuthzShadowRecord[] = [];
    setAuthzShadowSink((record) => records.push(record));
    anonymousRequest();
    // a helper called with no user carries no request: not shadowed
    expect(userHasScope(undefined, 'app:analytics:track')).toBe(false);
    shadowCheck('userHasScope', undefined, analyticsNeed, false);
    shadowCheck('userHasScope', undefined, analyticsNeed, false, {
      request: new Request(`${TEST_IDS.origin}/`),
    });
    expect(records).toEqual([]);
  });
});
