/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { system } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';
import { routeCtx, users, type FixtureUser } from '@curvenote/scms-server/testing';

const { session, createRole, updateRole, isRoleNameUnique, invalidateAnonScopes, prisma, tx } =
  vi.hoisted(() => {
    const txMock = {
      systemRoleScope: {
        upsert: vi.fn(),
        deleteMany: vi.fn(),
        findUnique: vi.fn(async (): Promise<{ scopes: string[] } | null> => null),
      },
      activity: { create: vi.fn() },
      // the row before the change, read with SELECT … FOR UPDATE: [] when there is none
      $queryRaw: vi.fn<
        (...args: unknown[]) => Promise<{ scopes: unknown; date_modified?: string }[]>
      >(async () => []),
    };
    return {
      session: { user: undefined as unknown },
      createRole: vi.fn(async () => ({ id: 'role-1' })),
      updateRole: vi.fn(async () => ({ id: 'role-1' })),
      isRoleNameUnique: vi.fn(async () => true),
      invalidateAnonScopes: vi.fn(),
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
    createRole,
    updateRole,
    isRoleNameUnique,
    invalidateAnonScopes,
    getPrismaClient: vi.fn(async () => prisma),
  };
});

import { action } from './route';

// A platform admin holds app:platform:admin through a custom role, not system:admin.
const platformAdmin = users.platformAdmin();

const systemAdmin = users.systemAdmin();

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

  // An ADMIN row of only [system:admin] is refused (it would leave nobody able to manage users
  // or system roles)
  it('edits system role scopes', async () => {
    const result = await post({
      intent: 'system-role-update',
      role: SystemRole.ADMIN,
      scopes: `${system.admin}, ${system.systemRoles.manage}, ${system.users.manage}, ${system.roles.read}, ${system.users.read}`,
    });
    expect(result).toMatchObject({ success: true });
    expect(tx.systemRoleScope.upsert).toHaveBeenCalled();
  });
});

describe('system.roles action: machine:*, job:read and job:update are never role-held', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = systemAdmin;
  });

  const refusal = (result: unknown) => (result as { data?: unknown }).data;

  it.each(['machine:uploads:commit', 'job:read', 'machine:endpoints:invoke'])(
    'refuses to create a custom role with %s, in the route action error shape',
    async (scope) => {
      const result = await post({
        intent: 'create',
        name: 'worker',
        title: 'Worker',
        description: 'Holds a worker scope',
        scopes: `app:works:feature, ${scope}`,
      });
      expect(statusOf(result)).toBe(400);
      expect(refusal(result)).toEqual({
        error: { type: 'general', message: expect.stringContaining(scope) },
      });
      expect(createRole).not.toHaveBeenCalled();
    },
  );

  it('still saves a custom role with job:create:cli-check (role-holdable)', async () => {
    const result = await post({
      intent: 'create',
      name: 'creator',
      title: 'Creator',
      description: 'Creates CLI checks',
      scopes: 'job:create:cli-check',
    });
    expect(result).toMatchObject({ success: true });
    expect(createRole).toHaveBeenCalled();
  });

  it('still saves the USER system role with job:create:cli-check (role-holdable)', async () => {
    const result = await post({
      intent: 'system-role-update',
      role: SystemRole.USER,
      scopes: 'work:list, job:create:cli-check',
    });
    expect(result).toMatchObject({ success: true });
    expect(tx.systemRoleScope.upsert).toHaveBeenCalled();
  });

  it('refuses to edit a custom role to add a job: scope', async () => {
    const result = await post({
      intent: 'update',
      id: 'role-1',
      title: 'Worker',
      description: 'Holds a worker scope',
      scopes: 'job:update',
    });
    expect(statusOf(result)).toBe(400);
    expect(refusal(result)).toEqual({
      error: { type: 'general', message: expect.stringContaining('job:update') },
    });
    expect(updateRole).not.toHaveBeenCalled();
  });

  it.each([SystemRole.USER, SystemRole.ADMIN, SystemRole.SYSTEM_SERVICE])(
    'refuses machine: and job: scopes on the %s system role',
    async (role) => {
      const result = await post({
        intent: 'system-role-update',
        role,
        scopes: `${role === SystemRole.USER ? 'work:list' : system.admin}, machine:uploads:commit, job:read`,
      });
      expect(statusOf(result)).toBe(400);
      expect(refusal(result)).toEqual({
        error: {
          type: 'general',
          message: expect.stringContaining('machine:uploads:commit, job:read'),
        },
      });
      expect(tx.systemRoleScope.upsert).not.toHaveBeenCalled();
    },
  );
});

// An anonymous caller never holds a site or work scope as an all grant
describe('system.roles action: the ANON role holds no site: or work: scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = systemAdmin;
  });

  it.each(['site:read', 'work:read'])(
    'system-role-update for ANON with %s returns 400 in the general error shape, and saves nothing',
    async (scope) => {
      const result = await post({
        intent: 'system-role-update',
        role: SystemRole.ANON,
        scopes: `app:analytics:track, ${scope}`,
      });
      expect(statusOf(result)).toBe(400);
      expect((result as { data?: unknown }).data).toEqual({
        error: { type: 'general', message: expect.stringContaining(scope) },
      });
      expect(tx.systemRoleScope.upsert).not.toHaveBeenCalled();
    },
  );

  it('still saves the ANON role with other scopes, and USER with site: and work: scopes', async () => {
    expect(
      await post({
        intent: 'system-role-update',
        role: SystemRole.ANON,
        scopes: 'app:analytics:track',
      }),
    ).toMatchObject({ success: true });
    expect(
      await post({
        intent: 'system-role-update',
        role: SystemRole.USER,
        scopes: 'site:read, work:list',
      }),
    ).toMatchObject({ success: true });
  });
});

// This process reads a changed ANON row on its next request, not up to a minute later
describe('system.roles action: a change to the ANON row is read at once', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = systemAdmin;
  });

  it('system-role-update and system-role-delete for ANON drop the cached ANON scopes', async () => {
    await post({ intent: 'system-role-update', role: SystemRole.ANON, scopes: 'app:help:request' });
    expect(invalidateAnonScopes).toHaveBeenCalledTimes(1);
    await post({ intent: 'system-role-delete', role: SystemRole.ANON });
    expect(invalidateAnonScopes).toHaveBeenCalledTimes(2);
  });

  it('a change to another role leaves them', async () => {
    await post({ intent: 'system-role-update', role: SystemRole.USER, scopes: 'work:list' });
    expect(invalidateAnonScopes).not.toHaveBeenCalled();
  });
});

describe('system.roles action: the ADMIN row keeps the scopes to repair it', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = systemAdmin;
  });

  // And the Users and Roles screens' read scopes
  const lockout = [
    system.admin,
    system.systemRoles.manage,
    system.users.manage,
    system.roles.read,
    system.users.read,
  ];
  const refusal = (result: unknown) => (result as { data?: unknown }).data;

  it.each(lockout)(
    'system-role-update for ADMIN without %s returns 400 naming it, and saves nothing',
    async (missing) => {
      const result = await post({
        intent: 'system-role-update',
        role: SystemRole.ADMIN,
        scopes: [...lockout.filter((s) => s !== missing), 'app:works:feature'].join(', '),
      });
      expect(statusOf(result)).toBe(400);
      expect(refusal(result)).toEqual({
        error: { type: 'general', message: expect.stringContaining(missing) },
      });
      expect(tx.systemRoleScope.upsert).not.toHaveBeenCalled();
      expect(tx.activity.create).not.toHaveBeenCalled();
    },
  );

  it('system-role-update for USER is not checked', async () => {
    const result = await post({
      intent: 'system-role-update',
      role: SystemRole.USER,
      scopes: 'app:works:feature',
    });
    expect(result).toMatchObject({ success: true });
  });

  it('system-role-delete for ADMIN is still allowed: the role falls back to the explicit list', async () => {
    const result = await post({ intent: 'system-role-delete', role: SystemRole.ADMIN });
    expect(result).toMatchObject({ success: true });
    expect(tx.systemRoleScope.deleteMany).toHaveBeenCalled();
  });
});

describe('system.roles action: the audit row of a system role scope change', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = systemAdmin;
  });

  const auditData = () =>
    (tx.activity.create.mock.calls[0][0] as { data: { activity_by_id: string; data: unknown } })
      .data;

  it('the scope audit row holds before and after, by the actor', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ scopes: ['work:list'] }]);
    await post({
      intent: 'system-role-update',
      role: SystemRole.USER,
      scopes: 'work:list, app:works:feature',
    });
    expect(tx.activity.create).toHaveBeenCalledTimes(1);
    expect(auditData()).toMatchObject({
      activity_by_id: systemAdmin.id,
      activity_type: 'ROLE_UPDATED',
      data: {
        role: SystemRole.USER,
        system_role: true,
        before: ['work:list'],
        after: ['work:list', 'app:works:feature'],
      },
    });
  });

  it('with no row before, before is null and default is true', async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);
    await post({ intent: 'system-role-update', role: SystemRole.USER, scopes: 'work:list' });
    expect(auditData()).toMatchObject({
      data: { role: SystemRole.USER, before: null, default: true, after: ['work:list'] },
    });
  });

  // Two saves at once each log the row the other left, not the same stale row
  it.each(['system-role-update', 'system-role-delete'])(
    '%s reads the row before the change with SELECT … FOR UPDATE inside the transaction',
    async (intent) => {
      await post({ intent, role: SystemRole.USER, scopes: 'work:list' });
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      const sql = (tx.$queryRaw.mock.calls[0][0] as unknown as string[]).join('?');
      expect(sql).toMatch(/FROM\s+"SystemRoleScope"/);
      expect(sql).toMatch(/FOR UPDATE/);
      expect(tx.systemRoleScope.findUnique).not.toHaveBeenCalled();
    },
  );

  it('a reset (delete) logs the row it removed as before, and after null (the code default)', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ scopes: ['work:list'] }]);
    await post({ intent: 'system-role-delete', role: SystemRole.USER });
    expect(auditData()).toMatchObject({
      data: {
        role: SystemRole.USER,
        system_role: true,
        deleted: true,
        before: ['work:list'],
        after: null,
      },
    });
  });
});

describe('system.roles action: a save from an old copy of the row is refused (lost update)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = systemAdmin;
  });

  const loaded = '2026-11-20T10:00:00.000Z';
  const changed = '2026-11-20T10:05:00.000Z';
  const errorOf = (result: unknown) =>
    (result as { data?: { error?: { type?: string; message?: string } } }).data?.error;

  it.each([
    ['system-role-update', { scopes: 'work:list' }],
    ['system-role-delete', {}],
  ])(
    '%s returns 409 in the general error shape when the row changed since the editor loaded it, and writes nothing',
    async (intent, fields) => {
      tx.$queryRaw.mockResolvedValueOnce([{ scopes: ['work:list'], date_modified: changed }]);
      const result = await post({
        intent,
        role: SystemRole.USER,
        expected_modified: loaded,
        ...fields,
      });
      expect(statusOf(result)).toBe(409);
      expect(errorOf(result)).toMatchObject({ type: 'general' });
      expect(errorOf(result)?.message).toContain('USER was changed by someone else');
      expect(tx.systemRoleScope.upsert).not.toHaveBeenCalled();
      expect(tx.systemRoleScope.deleteMany).not.toHaveBeenCalled();
      expect(tx.activity.create).not.toHaveBeenCalled();
    },
  );

  it('refuses a save expecting no row when someone has since created one', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ scopes: ['work:list'], date_modified: changed }]);
    const result = await post({
      intent: 'system-role-update',
      role: SystemRole.USER,
      scopes: 'work:list',
      expected_modified: '',
    });
    expect(statusOf(result)).toBe(409);
    expect(tx.systemRoleScope.upsert).not.toHaveBeenCalled();
  });

  it('saves when the row is the one the editor loaded', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ scopes: ['work:list'], date_modified: loaded }]);
    const result = await post({
      intent: 'system-role-update',
      role: SystemRole.USER,
      scopes: 'work:list, app:works:feature',
      expected_modified: loaded,
    });
    expect(result).toMatchObject({ success: true });
    expect(tx.systemRoleScope.upsert).toHaveBeenCalledTimes(1);
  });

  it('saves when the role had no row and still has none', async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);
    const result = await post({
      intent: 'system-role-update',
      role: SystemRole.USER,
      scopes: 'work:list',
      expected_modified: '',
    });
    expect(result).toMatchObject({ success: true });
  });

  it('does not check a post without expected_modified', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ scopes: ['work:list'], date_modified: changed }]);
    const result = await post({
      intent: 'system-role-update',
      role: SystemRole.USER,
      scopes: 'work:list',
    });
    expect(result).toMatchObject({ success: true });
  });
});
