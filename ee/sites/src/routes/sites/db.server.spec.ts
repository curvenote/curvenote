// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { site, system } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';
import { routeCtx, users, type FixtureUser } from '@curvenote/scms-server/testing';

/**
 * The My Sites grid lists every site for a user with site:list on every site
 * (`userHasGlobalScope(user, [site:list], 'site')`). In bypass, system:admin passes; with site:
 * scopes, an `all` grant decides.
 */
const prisma = vi.hoisted(() => ({
  site: { findMany: vi.fn(async () => []) },
  siteUser: { findMany: vi.fn(async () => []) },
}));
vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...(await importOriginal<typeof ScmsServer>()),
  getPrismaClient: vi.fn(async () => prisma),
}));

const { setAuthzEnforceForTests } = await import('@curvenote/scms-server');
const { dbListSiteCards } = await import('./db.server.js');

async function listsEverySite(user: FixtureUser): Promise<boolean> {
  prisma.site.findMany.mockClear();
  prisma.siteUser.findMany.mockClear();
  await dbListSiteCards(routeCtx({ user }) as never);
  return prisma.site.findMany.mock.calls.length > 0;
}

beforeEach(() => setAuthzEnforceForTests(null));
afterEach(() => setAuthzEnforceForTests(null));

describe('dbListSiteCards', () => {
  test('bypass: an admin lists every site; a user and a raw site:list custom role list their own', async () => {
    expect(await listsEverySite(users.systemAdmin())).toBe(true);
    expect(await listsEverySite(users.explicitAdmin())).toBe(true);
    expect(await listsEverySite(users.user())).toBe(false);
    expect(await listsEverySite(users.customRole([site.list]))).toBe(false);
    expect(await listsEverySite(users.systemAdminWithout(system.admin))).toBe(false);
  });

  test('site: scopes: an all grant of site:list lists every site; system:admin alone does not', async () => {
    setAuthzEnforceForTests({ site: 'scopes' });
    expect(await listsEverySite(users.explicitAdmin())).toBe(true);
    expect(await listsEverySite(users.customRole([site.list]))).toBe(true);
    expect(await listsEverySite(users.systemAdmin())).toBe(false);
    expect(await listsEverySite(users.user())).toBe(false);
  });
});
