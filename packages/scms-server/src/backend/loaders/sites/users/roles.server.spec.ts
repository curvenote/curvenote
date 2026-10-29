// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SiteContextWithUser } from '../../../context.site.server.js';

const db = vi.hoisted(() => ({
  dbAddSiteUserRole: vi.fn(),
  dbRemoveSiteUserRole: vi.fn(),
  dbGetUserWithSiteRoles: vi.fn(),
}));
vi.mock('./db.server.js', () => db);

const { grantSiteUserRole, revokeSiteUserRole } = await import('./roles.server.js');

const pablo = {
  id: 'u-pablo',
  display_name: 'Pablo',
  email: 'pablo@example.org',
  site_roles: [] as { site_id: string; role: string }[],
};

function siteCtx() {
  return {
    user: { id: 'u-marta', display_name: 'Marta', username: 'marta', email: 'marta@example.org' },
    site: { id: 's-test-site', name: 'test-site' },
    asBaseUrl: (path: string) => path,
    sendEmail: vi.fn(),
    sendSlackNotification: vi.fn(),
    trackEvent: vi.fn(),
    analytics: { flush: vi.fn() },
  } as unknown as SiteContextWithUser & {
    sendEmail: ReturnType<typeof vi.fn>;
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  pablo.site_roles = [];
  db.dbGetUserWithSiteRoles.mockImplementation(async (id: string) =>
    id === pablo.id ? pablo : id === 'u-marta' ? { id: 'u-marta', site_roles: [] } : null,
  );
});

describe('granting a site role', () => {
  test('adds the role once and sends one invitation email', async () => {
    const ctx = siteCtx();
    const result = await grantSiteUserRole(ctx, { userId: pablo.id, role: 'ADMIN' });
    expect(result).toEqual({ ok: true, info: 'user role granted' });
    expect(db.dbAddSiteUserRole).toHaveBeenCalledWith('s-test-site', pablo.id, 'ADMIN');
    expect(ctx.sendEmail).toHaveBeenCalledTimes(1);
  });

  test('granting a role the user already holds changes nothing', async () => {
    pablo.site_roles = [{ site_id: 's-test-site', role: 'ADMIN' }];
    const ctx = siteCtx();
    const result = await grantSiteUserRole(ctx, { userId: pablo.id, role: 'ADMIN' });
    expect(result).toEqual({ ok: true, info: 'user already has the requested role' });
    expect(db.dbAddSiteUserRole).not.toHaveBeenCalled();
    expect(ctx.sendEmail).not.toHaveBeenCalled();
  });

  test('nobody can change their own roles', async () => {
    const result = await grantSiteUserRole(siteCtx(), { userId: 'u-marta', role: 'ADMIN' });
    expect(result).toEqual({
      ok: false,
      status: 403,
      message: 'Users cannot modify their own roles',
    });
    expect(db.dbAddSiteUserRole).not.toHaveBeenCalled();
  });

  test('an unknown user is a 404', async () => {
    const result = await grantSiteUserRole(siteCtx(), { userId: 'u-nobody', role: 'ADMIN' });
    expect(result).toEqual({
      ok: false,
      status: 404,
      message: 'no user found for provided userId',
    });
  });
});

describe('revoking a site role', () => {
  test('removes a role the user holds', async () => {
    pablo.site_roles = [{ site_id: 's-test-site', role: 'ADMIN' }];
    const result = await revokeSiteUserRole(siteCtx(), { userId: pablo.id, role: 'ADMIN' });
    expect(result).toEqual({ ok: true, info: 'user role revoked' });
    expect(db.dbRemoveSiteUserRole).toHaveBeenCalledWith('s-test-site', pablo.id, 'ADMIN');
  });

  test('revoking a role the user does not hold is a 422', async () => {
    const result = await revokeSiteUserRole(siteCtx(), { userId: pablo.id, role: 'ADMIN' });
    expect(result).toEqual({
      ok: false,
      status: 422,
      message: 'user does not have specified role, cannot revoke it',
    });
    expect(db.dbRemoveSiteUserRole).not.toHaveBeenCalled();
  });
});
