/* eslint-disable import/no-extraneous-dependencies */
/**
 * The `require*` helpers (`src/backend/scopes.require.server.ts`) a signed-in-only route
 * calls to ask for a scope, and `jobCreateScope`, the scope `POST /v1/jobs` asks for per job type.
 *
 * Each helper is the existing scope helper (`userHasScopes`, `userHasSiteScope`,
 * `userHasWorkScope`) plus a throw, so it carries the same bypass and the same shadow. A real
 * user with system role ANON holds no scope; every other principal that a signed-in-only route
 * admits holds the scope that route asks for.
 */
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { SystemRole, WorkRole } from '@curvenote/scms-db';
import { app, flattenScopeTree, job, KnownJobTypes, site, work } from '@curvenote/scms-core/server';
import {
  jobCreateScope,
  requireScopes,
  requireSiteScope,
  requireWorkScope,
} from '../../src/backend/scopes.require.server.js';
import { SCOPE_FORMAT_REGEX } from '../../src/backend/roles.server.js';
import {
  noteAuthzRequest,
  setAuthzShadowSink,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import {
  caught,
  FIXTURE_SITES,
  FIXTURE_WORKS,
  makeUser,
  testConfig,
  users,
  TEST_IDS,
} from '../../src/testing/index.js';

const anonRoleUser = () => makeUser({ system_role: SystemRole.ANON });

async function statusOf(fn: () => unknown): Promise<number | undefined> {
  const thrown = await caught(fn);
  if (thrown === undefined) return undefined;
  if (thrown instanceof Response) return thrown.status;
  throw thrown;
}

describe('jobCreateScope', () => {
  test('jobCreateScope(CLI_CHECK) is job:create:cli-check', () => {
    expect(jobCreateScope('CLI_CHECK')).toBe('job:create:cli-check');
    expect(job.create.cliCheck).toBe('job:create:cli-check');
  });

  test('every job:create scope matches SCOPE_FORMAT_REGEX', () => {
    const scopes = [
      ...flattenScopeTree(job.create),
      ...Object.values(KnownJobTypes).map((type) => jobCreateScope(type)),
      jobCreateScope('EXTENSION_JOB_TYPE'),
    ];
    expect(scopes.filter((scope) => !SCOPE_FORMAT_REGEX.test(scope))).toEqual([]);
    expect(scopes.every((scope) => scope.startsWith('job:create:'))).toBe(true);
  });
});

describe('requireScopes', () => {
  test('requireScopes passes for a USER holding work:list and throws 403 for an ANON-role user', async () => {
    expect(await statusOf(() => requireScopes(users.user(), [work.list]))).toBeUndefined();
    expect(await statusOf(() => requireScopes(anonRoleUser(), [work.list]))).toBe(403);
  });

  test('requireScopes asks for every scope', async () => {
    expect(await statusOf(() => requireScopes(users.user(), [work.list, app.platform.admin]))).toBe(
      403,
    );
  });

  test('requireScopes throws 401 for no user, and the deny status when given', async () => {
    expect(await statusOf(() => requireScopes(undefined, [work.list]))).toBe(401);
    expect(await statusOf(() => requireScopes(anonRoleUser(), [work.list], { deny: 404 }))).toBe(
      404,
    );
  });

  test('requireScopes redirects when redirectTo is given', async () => {
    const thrown = (await caught(() =>
      requireScopes(anonRoleUser(), [work.list], { redirectTo: '/app' }),
    )) as Response;
    expect(thrown.status).toBe(302);
    expect(thrown.headers.get('Location')).toBe('/app');
  });

  test('requireScopes reads a site scope on the named site', async () => {
    const member = users.siteMember(FIXTURE_SITES.science);
    expect(
      await statusOf(() =>
        requireScopes(member, [site.read], { siteName: FIXTURE_SITES.science.name }),
      ),
    ).toBeUndefined();
    expect(
      await statusOf(() =>
        requireScopes(member, [site.read], { siteName: FIXTURE_SITES.other.name }),
      ),
    ).toBe(403);
  });
});

describe('requireSiteScope', () => {
  test('requireSiteScope passes for a site role holding the scope on the site and throws 403 elsewhere', async () => {
    const admin = users.siteAdmin(FIXTURE_SITES.science);
    expect(
      await statusOf(() => requireSiteScope(admin, site.publishing, FIXTURE_SITES.science.id)),
    ).toBeUndefined();
    expect(
      await statusOf(() => requireSiteScope(admin, site.publishing, FIXTURE_SITES.other.id)),
    ).toBe(403);
  });
});

describe('requireWorkScope', () => {
  test('requireWorkScope with deny 404 throws 404 for a user with no role on the work', async () => {
    expect(
      await statusOf(() =>
        requireWorkScope(users.user(), work.id.read, FIXTURE_WORKS.mine.id, { deny: 404 }),
      ),
    ).toBe(404);
    expect(
      await statusOf(() =>
        requireWorkScope(
          users.workOwner(FIXTURE_WORKS.other),
          work.id.read,
          FIXTURE_WORKS.mine.id,
          {
            deny: 404,
          },
        ),
      ),
    ).toBe(404);
  });

  test('requireWorkScope passes for OWNER, CONTRIBUTOR and VIEWER', async () => {
    for (const role of [WorkRole.OWNER, WorkRole.CONTRIBUTOR, WorkRole.VIEWER]) {
      const user = makeUser({ work_roles: [{ work_id: FIXTURE_WORKS.mine.id, role }] });
      expect(
        await statusOf(() =>
          requireWorkScope(user, work.id.read, FIXTURE_WORKS.mine.id, { deny: 404 }),
        ),
      ).toBeUndefined();
    }
  });

  test('requireWorkScope throws 403 by default', async () => {
    expect(
      await statusOf(() => requireWorkScope(users.user(), work.id.read, FIXTURE_WORKS.mine.id)),
    ).toBe(403);
  });
});

describe('the shadow', () => {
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

  test('requireScopes passes for a system admin through the bypass, and the shadow records admin_bypass', async () => {
    expect(
      await statusOf(() => requireScopes(seen(users.systemAdmin()), [app.uploads.create])),
    ).toBeUndefined();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      scope: app.uploads.create,
      legacy: true,
      authorize: false,
      reason: 'admin_bypass',
    });
  });

  test('requireScopes for a USER holding the scope records nothing', async () => {
    expect(await statusOf(() => requireScopes(seen(users.user()), [work.list]))).toBeUndefined();
    expect(records).toEqual([]);
  });
});
