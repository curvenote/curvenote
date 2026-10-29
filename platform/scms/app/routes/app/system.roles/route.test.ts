/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { system } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';

const { session, createRole, updateRole, isRoleNameUnique, prisma, tx } = vi.hoisted(() => {
  const txMock = {
    systemRoleScope: { upsert: vi.fn(), deleteMany: vi.fn() },
    activity: { create: vi.fn() },
  };
  return {
    session: { user: undefined as unknown },
    createRole: vi.fn(async () => ({ id: 'role-1' })),
    updateRole: vi.fn(async () => ({ id: 'role-1' })),
    isRoleNameUnique: vi.fn(async () => true),
    tx: txMock,
    prisma: {
      $transaction: vi.fn(async (fn: (t: typeof txMock) => Promise<unknown>) => fn(txMock)),
      systemRoleScope: { findMany: vi.fn(async () => []) },
    },
  };
});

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
    createRole,
    updateRole,
    isRoleNameUnique,
    getPrismaClient: vi.fn(async () => prisma),
  };
});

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

function post(fields: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const request = new Request('http://localhost/app/system/roles', { method: 'POST', body });
  return action({ request, params: {}, context: {} } as any);
}

function statusOf(result: unknown) {
  return (result as { init?: { status?: number } }).init?.status;
}

describe('system.roles action: a platform admin posting directly', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = platformAdmin;
  });

  it('refuses to create a custom role', async () => {
    await expect(
      post({
        intent: 'create',
        name: 'escalate',
        title: 'Escalate',
        description: 'Grants system admin',
        scopes: system.admin,
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(createRole).not.toHaveBeenCalled();
  });

  it('refuses to edit system role scopes', async () => {
    await expect(
      post({
        intent: 'system-role-update',
        role: SystemRole.USER,
        scopes: `app:works:feature, ${system.admin}`,
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(tx.systemRoleScope.upsert).not.toHaveBeenCalled();
  });

  it('refuses to reset system role scopes', async () => {
    await expect(
      post({ intent: 'system-role-delete', role: SystemRole.ADMIN }),
    ).rejects.toMatchObject({ status: 403 });
    expect(tx.systemRoleScope.deleteMany).not.toHaveBeenCalled();
  });
});

describe('system.roles action: system:* scopes for a system admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = systemAdmin;
  });

  it('refuses to create a custom role with a system:* scope', async () => {
    const result = await post({
      intent: 'create',
      name: 'escalate',
      title: 'Escalate',
      description: 'Grants system admin',
      scopes: `app:works:feature, ${system.admin}`,
    });
    expect(statusOf(result)).toBe(400);
    expect(createRole).not.toHaveBeenCalled();
  });

  it('refuses to edit a custom role to add a system:* scope', async () => {
    const result = await post({
      intent: 'update',
      id: 'role-1',
      title: 'Escalate',
      description: 'Grants system admin',
      scopes: system.admin,
    });
    expect(statusOf(result)).toBe(400);
    expect(updateRole).not.toHaveBeenCalled();
  });

  it('still creates custom roles without system:* scopes', async () => {
    const result = await post({
      intent: 'create',
      name: 'helper',
      title: 'Helper',
      description: 'Platform helper',
      scopes: 'app:platform:admin',
    });
    expect(result).toMatchObject({ success: true });
    expect(createRole).toHaveBeenCalled();
  });

  it('refuses system:* scopes on a role other than ADMIN or SYSTEM_SERVICE', async () => {
    const result = await post({
      intent: 'system-role-update',
      role: SystemRole.USER,
      scopes: `app:works:feature, ${system.admin}`,
    });
    expect(statusOf(result)).toBe(400);
    expect(tx.systemRoleScope.upsert).not.toHaveBeenCalled();
  });

  it('edits system role scopes', async () => {
    const result = await post({
      intent: 'system-role-update',
      role: SystemRole.ADMIN,
      scopes: system.admin,
    });
    expect(result).toMatchObject({ success: true });
    expect(tx.systemRoleScope.upsert).toHaveBeenCalled();
  });
});
