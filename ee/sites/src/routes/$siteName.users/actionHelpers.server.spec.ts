// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SiteContextWithUser } from '@curvenote/scms-server';

const mocks = vi.hoisted(() => ({
  dbGetUserByEmail: vi.fn(),
  grantSiteUserRole: vi.fn(),
  revokeSiteUserRole: vi.fn(),
}));
vi.mock('./db.server.js', () => ({ dbGetUserByEmail: mocks.dbGetUserByEmail }));
vi.mock('@curvenote/scms-server', () => ({
  sites: {
    users: {
      grantSiteUserRole: mocks.grantSiteUserRole,
      revokeSiteUserRole: mocks.revokeSiteUserRole,
    },
  },
}));

const { $actionGrantUserRole, $actionRevokeUserRole } = await import('./actionHelpers.server.js');

const ctx = {} as SiteContextWithUser;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('site users actions', () => {
  test('a grant by email resolves the user, grants the role to that id and returns its info', async () => {
    mocks.dbGetUserByEmail.mockResolvedValue({ id: 'u-pablo' });
    mocks.grantSiteUserRole.mockResolvedValue({ ok: true, info: 'user role granted' });
    const result = await $actionGrantUserRole(ctx, { email: 'pablo@example.org', role: 'ADMIN' });
    expect(mocks.grantSiteUserRole).toHaveBeenCalledWith(ctx, { userId: 'u-pablo', role: 'ADMIN' });
    expect(result).toEqual({ info: 'user role granted' });
  });

  test('a grant to an unknown email is a 404 error the form can show, and grants nothing', async () => {
    mocks.dbGetUserByEmail.mockResolvedValue(null);
    const result = await $actionGrantUserRole(ctx, { email: 'nobody@example.org', role: 'ADMIN' });
    expect(result).toMatchObject({
      init: { status: 404 },
      data: { error: { type: 'general', message: 'no user found for provided email' } },
    });
    expect(mocks.grantSiteUserRole).not.toHaveBeenCalled();
  });

  test('a refused change keeps its status and message', async () => {
    mocks.grantSiteUserRole.mockResolvedValue({
      ok: false,
      status: 403,
      message: 'Users cannot modify their own roles',
    });
    const result = await $actionGrantUserRole(ctx, { userId: 'u-marta', role: 'ADMIN' });
    expect(result).toMatchObject({
      init: { status: 403 },
      data: { error: { type: 'general', message: 'Users cannot modify their own roles' } },
    });
  });

  test('a revoke by user id goes straight to the shared revoke', async () => {
    mocks.revokeSiteUserRole.mockResolvedValue({ ok: true, info: 'user role revoked' });
    await $actionRevokeUserRole(ctx, { userId: 'u-pablo', role: 'MEMBER' });
    expect(mocks.dbGetUserByEmail).not.toHaveBeenCalled();
    expect(mocks.revokeSiteUserRole).toHaveBeenCalledWith(ctx, {
      userId: 'u-pablo',
      role: 'MEMBER',
    });
  });
});
