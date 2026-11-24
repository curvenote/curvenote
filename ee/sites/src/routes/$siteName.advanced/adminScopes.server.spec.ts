// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { system } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';
import { routeCtx, users, type FixtureUser } from '@curvenote/scms-server/testing';

/**
 * The Advanced page's loader shows the live-DOI lock override with
 * system:doi:override-lock and the own-prefix switch with system:sites:doi-prefix:manage, and
 * making a site with live DOIs private is allowed with system:doi:override-lock, not system:admin.
 * In bypass mode an admin passes either way; with general: scopes only the holder does.
 */
const SITE = { id: 'site-a', name: 'test-site', title: 'Test', private: false, metadata: {} };
const state = vi.hoisted(() => ({ ctx: undefined as unknown }));
const prisma = vi.hoisted(() => ({
  doiRegistration: { count: vi.fn(async () => 2) },
  site: { findUnique: vi.fn(async () => ({ data: {} })), update: vi.fn(async () => ({})) },
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...(await importOriginal<typeof ScmsServer>()),
  withAppSiteContext: vi.fn(async () => state.ctx),
  getPrismaClient: vi.fn(async () => prisma),
}));
vi.mock('../../backend/db.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  getSiteWithAppData: vi.fn(async () => ({ ...SITE, data: {} })),
}));

const { setAuthzEnforceForTests } = await import('@curvenote/scms-server');
const { loader } = await import('./route.js');
const { actionUpdateSiteSettings } = await import('./actionHelper.server.js');

function ctxFor(user: FixtureUser) {
  state.ctx = { ...routeCtx({ user }), site: { ...SITE }, siteDTO: { ...SITE } };
  return state.ctx as never;
}

async function flags(user: FixtureUser) {
  ctxFor(user);
  const { canOverrideDoiLock, canManageDoiPrefix } = await loader({
    request: new Request('https://scms.test/app/sites/test-site/advanced'),
    params: { siteName: SITE.name },
  } as never);
  return { canOverrideDoiLock, canManageDoiPrefix };
}

async function makePrivate(user: FixtureUser): Promise<number> {
  const form = new FormData();
  form.set('title', 'Test');
  form.set('private', 'private');
  const result = (await actionUpdateSiteSettings(ctxFor(user), form)) as {
    init?: { status?: number };
  };
  return result?.init?.status ?? 200;
}

beforeEach(() => setAuthzEnforceForTests(null));
afterEach(() => setAuthzEnforceForTests(null));

describe('Advanced loader flags (row 11)', () => {
  it('bypass: an admin gets both; a site admin neither', async () => {
    expect(await flags(users.explicitAdmin())).toEqual({
      canOverrideDoiLock: true,
      canManageDoiPrefix: true,
    });
    expect(await flags(users.systemAdmin())).toEqual({
      canOverrideDoiLock: true,
      canManageDoiPrefix: true,
    });
    expect(await flags(users.siteAdmin({ id: SITE.id, name: SITE.name }))).toEqual({
      canOverrideDoiLock: false,
      canManageDoiPrefix: false,
    });
  });

  it('general: scopes: each flag follows its own scope', async () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(await flags(users.systemAdminWithout(system.doi.overrideLock))).toEqual({
      canOverrideDoiLock: false,
      canManageDoiPrefix: true,
    });
    expect(await flags(users.systemAdminWithout(system.sites.doiPrefix.manage))).toEqual({
      canOverrideDoiLock: true,
      canManageDoiPrefix: false,
    });
    expect(await flags(users.systemAdmin())).toEqual({
      canOverrideDoiLock: false,
      canManageDoiPrefix: false,
    });
  });
});

describe('making a site with live DOIs private (row 12)', () => {
  it('bypass: an admin may; a site admin is refused (409)', async () => {
    expect(await makePrivate(users.explicitAdmin())).toBe(200);
    expect(await makePrivate(users.siteAdmin({ id: SITE.id, name: SITE.name }))).toBe(409);
  });

  it('general: scopes: only the holder of system:doi:override-lock may', async () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(await makePrivate(users.explicitAdmin())).toBe(200);
    expect(await makePrivate(users.systemAdminWithout(system.doi.overrideLock))).toBe(409);
  });
});
