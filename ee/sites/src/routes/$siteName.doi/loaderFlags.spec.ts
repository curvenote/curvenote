// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { system } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';
import { routeCtx, users, type FixtureUser } from '@curvenote/scms-server/testing';

/**
 * The DOI page's loader says whether the user may link, unlink and reset a
 * Curvenote-linked role (`canManageDoiRoles`, from system:doi:roles:manage), not whether it is a
 * system admin. In bypass mode an admin passes; with general: scopes only the holder does.
 */
const SITE = { id: 'site-a', name: 'test-site', title: 'Test', private: false, metadata: {} };
const state = vi.hoisted(() => ({ ctx: undefined as unknown }));

vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...(await importOriginal<typeof ScmsServer>()),
  withAppSiteContext: vi.fn(async () => state.ctx),
  getPrismaClient: vi.fn(async () => ({})),
}));
vi.mock('../../backend/db.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  getSiteWithAppData: vi.fn(async () => ({ ...SITE, data: {} })),
}));
vi.mock('../../backend/doi/db.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetDoiConfig: vi.fn(async () => null),
}));

const { setAuthzEnforceForTests } = await import('@curvenote/scms-server');
const { loader } = await import('./route.js');

async function canManageDoiRoles(user: FixtureUser): Promise<boolean> {
  state.ctx = { ...routeCtx({ user }), site: { ...SITE }, siteDTO: { ...SITE } };
  const result = await loader({
    request: new Request('https://scms.test/app/sites/test-site/doi'),
    params: { siteName: SITE.name },
  } as never);
  return result.canManageDoiRoles;
}

beforeEach(() => {
  setAuthzEnforceForTests(null);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setAuthzEnforceForTests(null);
  vi.restoreAllMocks();
});

describe('DOI loader canManageDoiRoles (row 15)', () => {
  it('bypass: an admin may manage the role', async () => {
    expect(await canManageDoiRoles(users.explicitAdmin())).toBe(true);
    expect(await canManageDoiRoles(users.systemAdmin())).toBe(true);
  });

  it('general: scopes: only a holder of system:doi:roles:manage may', async () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(await canManageDoiRoles(users.explicitAdmin())).toBe(true);
    expect(await canManageDoiRoles(users.systemAdminWithout(system.doi.roles.manage))).toBe(false);
  });

  it('a site admin with the DOI feature flag may not', async () => {
    const siteAdmin = users.siteAdmin({ id: SITE.id, name: SITE.name });
    siteAdmin.roles = users.customRole(['app:sites:doi:feature']).roles;
    expect(await canManageDoiRoles(siteAdmin)).toBe(false);
  });
});
