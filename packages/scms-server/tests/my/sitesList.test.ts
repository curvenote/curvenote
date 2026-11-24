/* eslint-disable import/no-extraneous-dependencies */
/**
 * `GET /v1/my/sites` lists every site for a user with `site:list` on every site
 * (`userHasGlobalScope(user, [site:list], 'site')`): in bypass that is a holder of
 * system:admin; with site: scopes, an `all` grant of site:list from a system role or a custom
 * role.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { site, system } from '@curvenote/scms-core/server';
import { routeCtx, users, type FixtureUser } from '../../src/testing/index.js';

const prisma = vi.hoisted(() => ({
  site: { findMany: vi.fn(async () => []) },
  siteUser: { findMany: vi.fn(async () => []) },
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => prisma),
}));

import listMySites from '../../src/backend/loaders/my/sites.server.js';
import { setAuthzEnforceForTests } from '../../src/backend/authz/shadow.server.js';

async function listsEverySite(user: FixtureUser): Promise<boolean> {
  prisma.site.findMany.mockClear();
  prisma.siteUser.findMany.mockClear();
  await listMySites(routeCtx({ user }) as never);
  const all = prisma.site.findMany.mock.calls.length > 0;
  const own = prisma.siteUser.findMany.mock.calls.length > 0;
  expect(all !== own, 'exactly one of the two lookups').toBe(true);
  return all;
}

beforeEach(() => setAuthzEnforceForTests(null));
afterEach(() => setAuthzEnforceForTests(null));

describe('GET /v1/my/sites: every site, or the sites the user has a role on (row 7)', () => {
  test('bypass: the admin and the explicit admin list every site; a user and a raw site:list custom role list their own', async () => {
    expect(await listsEverySite(users.systemAdmin())).toBe(true);
    expect(await listsEverySite(users.explicitAdmin())).toBe(true);
    expect(await listsEverySite(users.user())).toBe(false);
    expect(await listsEverySite(users.siteAdmin())).toBe(false);
    expect(await listsEverySite(users.customRole([site.list]))).toBe(false);
    expect(await listsEverySite(users.systemAdminWithout(system.admin))).toBe(false);
  });

  test('site: scopes: an all grant of site:list lists every site; system:admin alone does not', async () => {
    setAuthzEnforceForTests({ site: 'scopes' });
    expect(await listsEverySite(users.explicitAdmin())).toBe(true);
    expect(await listsEverySite(users.customRole([site.list]))).toBe(true);
    expect(await listsEverySite(users.systemAdmin())).toBe(false);
    expect(await listsEverySite(users.systemAdminWithout(site.list))).toBe(false);
    expect(await listsEverySite(users.user())).toBe(false);
  });
});
