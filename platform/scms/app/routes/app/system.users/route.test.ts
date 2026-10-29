/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { system } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';

const { session, dbUpdateUserSystemRole } = vi.hoisted(() => ({
  session: { user: undefined as unknown },
  dbUpdateUserSystemRole: vi.fn(async (id: string, role: string) => ({ id, system_role: role })),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return {
    ...actual,
    // The same check as the real withAppAdminContext, on the signed-in user
    withAppAdminContext: vi.fn(async () => {
      if (!actual.userHasScope(session.user as any, system.admin)) {
        throw new Response(null, { status: 403 });
      }
      return { user: session.user };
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
const platformAdmin = {
  id: 'platform-admin',
  system_role: SystemRole.USER,
  system_scopes: [],
  roles: [{ role: { scopes: ['app:platform:admin'] } }],
  site_roles: [],
  work_roles: [],
};

const systemAdmin = {
  id: 'system-admin',
  system_role: SystemRole.ADMIN,
  system_scopes: [system.admin],
  roles: [],
  site_roles: [],
  work_roles: [],
};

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

  it('lets a system admin change another user', async () => {
    session.user = systemAdmin;
    const result = await updateSystemRole('other-user', SystemRole.ADMIN);
    expect(result).toMatchObject({ success: true });
    expect(dbUpdateUserSystemRole).toHaveBeenCalledWith('other-user', SystemRole.ADMIN);
  });

  it('still stops a system admin changing their own system role', async () => {
    session.user = systemAdmin;
    const result = await updateSystemRole(systemAdmin.id, SystemRole.USER);
    expect(statusOf(result)).toBe(400);
    expect(dbUpdateUserSystemRole).not.toHaveBeenCalled();
  });
});
