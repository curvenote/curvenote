/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { system } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';
import { routeCtx, users, type FixtureUser } from '@curvenote/scms-server/testing';
import { LastAdminError } from '@curvenote/scms-server';

const { session, dbUpdateUserSystemRole } = vi.hoisted(() => ({
  session: { user: undefined as unknown },
  dbUpdateUserSystemRole: vi.fn(async (_actor: string, id: string, role: string) => ({
    id,
    system_role: role,
  })),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return {
    ...actual,
    // The same checks as the real withAppSystemContext, on the signed-in user: the
    // admin gate, then the screen's scopes
    withAppSystemContext: vi.fn(async (_args: unknown, scopes: string[]) => {
      if (
        !actual.userHasScope(session.user as any, system.admin) ||
        !actual.userHasScopes(session.user as any, scopes)
      ) {
        throw new Response(null, { status: 403 });
      }
      return routeCtx({ user: session.user as FixtureUser });
    }),
  };
});

vi.mock('./db.server', () => ({
  dbCountSystemUsers: vi.fn(),
  dbGetSystemUsers: vi.fn(),
  dbUpdateUserSystemRole,
}));

import { action } from './route';

// A platform admin holds app:platform:admin through a custom role, not system:admin.
const platformAdmin = users.platformAdmin();

const systemAdmin = users.systemAdmin();

function updateSystemRole(userId: string, systemRole: SystemRole) {
  const body = new FormData();
  body.set('intent', 'updateSystemRole');
  body.set('userId', userId);
  body.set('systemRole', systemRole);
  const request = new Request('http://localhost/app/system/users', { method: 'POST', body });
  return action({ request, params: {}, context: {} } as any);
}

function statusOf(result: unknown) {
  return (result as { init?: { status?: number } }).init?.status;
}

describe('system.users action: changing system_role', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([SystemRole.ADMIN, SystemRole.SYSTEM_SERVICE, SystemRole.USER])(
    'refuses a platform admin posting directly to set another user to %s',
    async (role) => {
      session.user = platformAdmin;
      await expect(updateSystemRole('other-user', role)).rejects.toMatchObject({ status: 403 });
      expect(dbUpdateUserSystemRole).not.toHaveBeenCalled();
    },
  );

  // The change names who made it (the audit row's author)
  it('lets a system admin change another user, as the actor', async () => {
    session.user = systemAdmin;
    const result = await updateSystemRole('other-user', SystemRole.ADMIN);
    expect(result).toMatchObject({ success: true });
    expect(dbUpdateUserSystemRole).toHaveBeenCalledWith(
      systemAdmin.id,
      'other-user',
      SystemRole.ADMIN,
    );
  });

  it('still stops a system admin changing their own system role', async () => {
    session.user = systemAdmin;
    const result = await updateSystemRole(systemAdmin.id, SystemRole.USER);
    expect(statusOf(result)).toBe(400);
    expect(dbUpdateUserSystemRole).not.toHaveBeenCalled();
  });
});

describe('system.users action: the last active admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = systemAdmin;
  });

  it('updateSystemRole returns 409 for the last admin, in the route action error shape', async () => {
    dbUpdateUserSystemRole.mockRejectedValueOnce(new LastAdminError('the last active admin'));
    const result = await updateSystemRole('last-admin', SystemRole.USER);
    expect(statusOf(result)).toBe(409);
    expect((result as { data?: unknown }).data).toEqual({
      error: { type: 'general', message: expect.stringMatching(/last active admin/i) },
    });
  });

  it('other failures keep their 500', async () => {
    dbUpdateUserSystemRole.mockRejectedValueOnce(new Error('Invalid system role'));
    const result = await updateSystemRole('other-user', 'NOT_A_ROLE' as SystemRole);
    expect(statusOf(result)).toBe(500);
  });
});

// An empty form is the caller's mistake, answered in the route action error shape
describe('system.users action: an empty updateSystemRole form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = systemAdmin;
  });

  it('returns 400 in the general error shape, and writes nothing', async () => {
    const body = new FormData();
    body.set('intent', 'updateSystemRole');
    const request = new Request('http://localhost/app/system/users', { method: 'POST', body });
    const result = await action({ request, params: {}, context: {} } as any);
    expect(statusOf(result)).toBe(400);
    expect((result as { data?: unknown }).data).toMatchObject({
      error: { type: 'general', message: expect.any(String) },
    });
    expect(dbUpdateUserSystemRole).not.toHaveBeenCalled();
  });
});
