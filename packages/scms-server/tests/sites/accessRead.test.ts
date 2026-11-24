/* eslint-disable import/no-extraneous-dependencies */
/**
 * `access.read` (`src/backend/loaders/sites/access/read.server.ts`), which
 * `withSecureSiteContext` runs for every GET under `/v1/sites/:siteName` it serves (collections,
 * kinds, DOI, works, published).
 *
 * A non-private site is open to everyone; the shadow decides the same read from the site's virtual
 * PUBLIC role (and, for a signed-in user, UNRESTRICTED), so it records nothing. A private site asks
 * for `site:read`, then falls through to a site token. A custom role holding raw `site:read`
 * without `site:submissions:read` reads private sites.
 *
 * The real `access.read`, on fixture contexts, with the shadow logging to a sink.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { site as siteScopes } from '@curvenote/scms-core/server';
import read from '../../src/backend/loaders/sites/access/read.server.js';
import {
  noteAuthzRequest,
  setAuthzShadowSink,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import { caught, testConfig, users, TEST_IDS, type FixtureUser } from '../../src/testing/index.js';

const PUBLIC_SITE = { id: 'site-science', name: 'science', private: false, restricted: false };
const PRIVATE_SITE = { id: 'site-private', name: 'private', private: true, restricted: false };

type Site = typeof PUBLIC_SITE;

/**
 * A site context as `withSecureSiteContext` builds it, with the shadow on: the user is noted as
 * `Context`'s user setter notes it, or with no user the request, as `withContext` notes it.
 */
function siteCtx(site: Site, user: FixtureUser | undefined, authorization?: string) {
  const headers: Record<string, string> = authorization ? { Authorization: authorization } : {};
  const request = new Request(`${TEST_IDS.origin}/v1/sites/${site.name}/works`, { headers });
  noteAuthzRequest(user, request, testConfig({ api: { authzShadow: 'log' } }), {
    routePattern: '/v1/sites/:siteName/works',
  });
  return {
    site,
    user,
    request,
    verifySiteToken: vi.fn(async () => {
      throw new Response(null, { status: 401 });
    }),
  } as any;
}

let records: AuthzShadowRecord[] = [];

beforeEach(() => {
  records = [];
  setAuthzShadowSink((record) => records.push(record));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  setAuthzShadowSink(null);
  vi.restoreAllMocks();
});

const privateSite = { id: PRIVATE_SITE.id, name: PRIVATE_SITE.name };

describe('access.read on a public site', () => {
  test('public site, anonymous: true, no shadow record', async () => {
    await expect(read(siteCtx(PUBLIC_SITE, undefined))).resolves.toBe(true);
    expect(records).toEqual([]);
  });

  test('public site, signed-in USER with no role: true, no shadow record', async () => {
    await expect(read(siteCtx(PUBLIC_SITE, users.user()))).resolves.toBe(true);
    expect(records).toEqual([]);
  });

  test('public, restricted site, signed-in USER with no role: true, no shadow record', async () => {
    const restricted = { ...PUBLIC_SITE, restricted: true };
    await expect(read(siteCtx(restricted, users.user()))).resolves.toBe(true);
    expect(records).toEqual([]);
  });
});

describe('access.read on a private site', () => {
  test('private site, site MEMBER: true', async () => {
    await expect(read(siteCtx(PRIVATE_SITE, users.siteMember(privateSite)))).resolves.toBe(true);
    expect(records).toEqual([]);
  });

  test('private site, site ADMIN: true', async () => {
    await expect(read(siteCtx(PRIVATE_SITE, users.siteAdmin(privateSite)))).resolves.toBe(true);
    expect(records).toEqual([]);
  });

  test('private site, site SUBMITTER: falls through to the site token', async () => {
    const err = await caught(() => read(siteCtx(PRIVATE_SITE, users.siteSubmitter(privateSite))));
    expect(err).toBeInstanceOf(Response);
    expect((err as Response).status).toBe(401);
  });

  test('private site, anonymous: falls through to the site token', async () => {
    const err = await caught(() => read(siteCtx(PRIVATE_SITE, undefined)));
    expect((err as Response).status).toBe(401);
    expect(records).toEqual([]);
  });

  test('private site, a site MEMBER of another site: falls through to the site token', async () => {
    const err = await caught(() => read(siteCtx(PRIVATE_SITE, users.siteMember())));
    expect((err as Response).status).toBe(401);
  });

  test('private site, custom role holding raw site:submissions:read and site:read (after the migration): true', async () => {
    const user = users.customRole([siteScopes.submissions.read, siteScopes.read]);
    await expect(read(siteCtx(PRIVATE_SITE, user))).resolves.toBe(true);
  });

  test('private site, custom role holding raw site:read only: true', async () => {
    const user = users.customRole([siteScopes.read]);
    await expect(read(siteCtx(PRIVATE_SITE, user))).resolves.toBe(true);
  });

  test('private site, custom role holding raw site:submissions:read only (no migration run): false', async () => {
    const user = users.customRole([siteScopes.submissions.read]);
    const ctx = siteCtx(PRIVATE_SITE, user, 'Bearer not-a-site-token');
    const err = await caught(() => read(ctx));
    // the scope no longer reaches the read: the request falls through to the site token
    expect(ctx.verifySiteToken).toHaveBeenCalledWith('not-a-site-token');
    expect((err as Response).status).toBe(401);
  });

  test('private site, system admin: true through the bypass; shadow records admin_bypass', async () => {
    const admin = users.systemAdmin();
    await expect(read(siteCtx(PRIVATE_SITE, admin))).resolves.toBe(true);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      helper: 'userHasScope',
      route: { method: 'GET', path: '/v1/sites/:siteName/works' },
      principal: 'user',
      user_id: admin.id,
      scope: siteScopes.read,
      legacy: true,
      authorize: false,
      reason: 'admin_bypass',
    });
  });
});
