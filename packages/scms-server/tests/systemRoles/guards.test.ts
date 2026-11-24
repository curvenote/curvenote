/* eslint-disable import/no-extraneous-dependencies */
/**
 * Audit and guards for system-role changes.
 *
 * - A change of a user's system role writes ROLE_ASSIGNED { user_id, data: { system_role: true,
 *   from, to } }, in the same transaction as the change.
 * - Nobody can demote or disable the last active admin (system role ADMIN, not disabled, not
 *   pending): the check locks the active admin rows (SELECT … FOR UPDATE) in the transaction that
 *   writes, so two demotions at once cannot both pass.
 * - The ADMIN row must keep system:admin, system:system-roles:manage and system:users:manage, or
 *   nobody could open the System area or repair the row.
 * - Only a holder of system:users:manage may disable an ADMIN or SYSTEM_SERVICE user or the
 *   submissions service account. The check is userHasScope, so while admins still pass every
 *   check through `system:admin`, a system admin passes it even when the ADMIN row lacks the
 *   scope: the shadow records that as admin_bypass, and authorize() over the explicit grants
 *   refuses it.
 *
 * The database is a mocked transaction client; the real one is in
 * platform/scms/tests/integration/auth/system-role-audit.spec.ts.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { system } from '@curvenote/scms-core/server';
import {
  ADMIN_LOCKOUT_SCOPES,
  AdminRowLockoutError,
  LastAdminError,
  assertAdminRowKeepsAccess,
  assertNotLastActiveAdmin,
  changeUserSystemRole,
  mayDisableUser,
  recordSystemRoleChange,
} from '../../src/backend/loaders/systemRoles.server.js';
import { ADMIN_SYSTEM_SCOPES } from '../../src/backend/adminScopes.js';
import { decide } from '../../src/backend/authz/authorize.js';
import { principalForUser } from '../../src/backend/authz/principal.server.js';
import {
  noteAuthzRequest,
  setAuthzShadowSink,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import { makeUser, testConfig, TEST_IDS, users } from '../../src/testing/index.js';

type Row = { id: string; system_role: SystemRole };

/** A transaction client over a list of users; records the order of its calls. */
function fakeTx(
  rows: (Row & { disabled?: boolean; pending?: boolean; ready_for_approval?: boolean })[],
) {
  const calls: string[] = [];
  const sql: string[] = [];
  const tx = {
    $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
      const text = strings.join('?');
      calls.push('lock');
      sql.push(text);
      // what the query asks for: active ADMIN users (the filters the query names)
      const readyCounts = !/ready_for_approval\s*=\s*false/i.test(text);
      return rows
        .filter(
          (r) =>
            r.system_role === SystemRole.ADMIN &&
            !r.disabled &&
            !r.pending &&
            (readyCounts || !r.ready_for_approval),
        )
        .map(({ id }) => ({ id }));
    }),
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        calls.push('read');
        const row = rows.find((r) => r.id === where.id);
        return row ? { id: row.id, system_role: row.system_role } : null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        calls.push('update');
        const row = rows.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return { id: row.id };
      }),
    },
    activity: {
      create: vi.fn(async () => {
        calls.push('activity');
        return { id: 'a-1' };
      }),
    },
  };
  return { tx, calls, sql };
}

describe('changeUserSystemRole and the last active admin', () => {
  test('demoting one of two active admins passes and writes ROLE_ASSIGNED with from/to', async () => {
    const { tx } = fakeTx([
      { id: 'a', system_role: SystemRole.ADMIN },
      { id: 'b', system_role: SystemRole.ADMIN },
    ]);
    const result = await changeUserSystemRole(tx as any, 'actor', 'a', SystemRole.USER);
    expect(result).toEqual({ changed: true, from: SystemRole.ADMIN, to: SystemRole.USER });
    expect(tx.user.update).toHaveBeenCalledTimes(1);
    expect(tx.activity.create).toHaveBeenCalledTimes(1);
    expect(tx.activity.create.mock.calls[0]).toEqual([
      {
        data: expect.objectContaining({
          activity_by_id: 'actor',
          activity_type: 'ROLE_ASSIGNED',
          user_id: 'a',
          data: { system_role: true, from: SystemRole.ADMIN, to: SystemRole.USER },
        }),
        select: { id: true },
      },
    ]);
  });

  test('demoting the last active admin throws LastAdminError and writes nothing', async () => {
    const { tx } = fakeTx([
      { id: 'a', system_role: SystemRole.ADMIN },
      { id: 'u', system_role: SystemRole.USER },
    ]);
    await expect(changeUserSystemRole(tx as any, 'actor', 'a', SystemRole.USER)).rejects.toThrow(
      LastAdminError,
    );
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.activity.create).not.toHaveBeenCalled();
  });

  test('a disabled or pending admin does not count as active', async () => {
    const { tx, sql } = fakeTx([
      { id: 'a', system_role: SystemRole.ADMIN },
      { id: 'off', system_role: SystemRole.ADMIN, disabled: true },
      { id: 'new', system_role: SystemRole.ADMIN, pending: true },
    ]);
    await expect(changeUserSystemRole(tx as any, 'actor', 'a', SystemRole.USER)).rejects.toThrow(
      LastAdminError,
    );
    expect(sql[0]).toMatch(/disabled\s*=\s*false/i);
    expect(sql[0]).toMatch(/pending\s*=\s*false/i);
  });

  // withAppContext locks out a user waiting for approval, so such an admin is not active
  test('an admin waiting for approval (ready_for_approval) does not count as active', async () => {
    const { tx, sql } = fakeTx([
      { id: 'a', system_role: SystemRole.ADMIN },
      { id: 'waiting', system_role: SystemRole.ADMIN, ready_for_approval: true },
    ]);
    await expect(changeUserSystemRole(tx as any, 'actor', 'a', SystemRole.USER)).rejects.toThrow(
      LastAdminError,
    );
    expect(sql[0]).toMatch(/ready_for_approval\s*=\s*false/i);
  });

  test('the check runs inside the transaction and locks the admin rows before the update', async () => {
    const { tx, calls, sql } = fakeTx([
      { id: 'a', system_role: SystemRole.ADMIN },
      { id: 'b', system_role: SystemRole.ADMIN },
    ]);
    await changeUserSystemRole(tx as any, 'actor', 'b', SystemRole.SERVICE);
    expect(sql[0]).toMatch(/FROM\s+"User"/);
    expect(sql[0]).toMatch(/FOR UPDATE/);
    // in one order (by id), so two transactions lock the same rows in the same order
    expect(sql[0]).toMatch(/ORDER BY id/);
    expect(calls).toEqual(['lock', 'read', 'update', 'activity']);
  });

  test('a demotion of a user who is not an active admin is not refused', async () => {
    const { tx } = fakeTx([
      { id: 'a', system_role: SystemRole.ADMIN },
      { id: 'off', system_role: SystemRole.ADMIN, disabled: true },
    ]);
    await expect(
      changeUserSystemRole(tx as any, 'actor', 'off', SystemRole.USER),
    ).resolves.toMatchObject({ changed: true });
  });

  test('promoting to ADMIN needs no check, and a change to the same role writes nothing', async () => {
    const { tx } = fakeTx([
      { id: 'a', system_role: SystemRole.ADMIN },
      { id: 'u', system_role: SystemRole.USER },
    ]);
    await changeUserSystemRole(tx as any, 'actor', 'u', SystemRole.ADMIN);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.activity.create).toHaveBeenCalledTimes(1);

    tx.activity.create.mockClear();
    tx.user.update.mockClear();
    const same = await changeUserSystemRole(tx as any, 'actor', 'a', SystemRole.ADMIN);
    expect(same).toEqual({ changed: false, from: SystemRole.ADMIN, to: SystemRole.ADMIN });
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.activity.create).not.toHaveBeenCalled();
  });

  test('an unknown user throws before any write', async () => {
    const { tx } = fakeTx([{ id: 'a', system_role: SystemRole.ADMIN }]);
    await expect(
      changeUserSystemRole(tx as any, 'actor', 'nobody', SystemRole.USER),
    ).rejects.toThrow(/not found/i);
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  test('assertNotLastActiveAdmin (used when disabling) refuses the last active admin only', async () => {
    const one = fakeTx([{ id: 'a', system_role: SystemRole.ADMIN }]);
    await expect(assertNotLastActiveAdmin(one.tx as any, 'a')).rejects.toBeInstanceOf(
      LastAdminError,
    );
    await expect(assertNotLastActiveAdmin(one.tx as any, 'someone-else')).resolves.toBeUndefined();
    const two = fakeTx([
      { id: 'a', system_role: SystemRole.ADMIN },
      { id: 'b', system_role: SystemRole.ADMIN },
    ]);
    await expect(assertNotLastActiveAdmin(two.tx as any, 'a')).resolves.toBeUndefined();
  });

  test('recordSystemRoleChange writes scope-free data: who, whom, from and to', async () => {
    const { tx } = fakeTx([]);
    await recordSystemRoleChange(tx as any, 'actor', 'u', SystemRole.USER, SystemRole.ADMIN);
    const { data } = tx.activity.create.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(data).toMatchObject({
      activity_by_id: 'actor',
      activity_type: 'ROLE_ASSIGNED',
      user_id: 'u',
      data: { system_role: true, from: SystemRole.USER, to: SystemRole.ADMIN },
    });
    expect(JSON.stringify(data)).not.toMatch(/@/);
  });
});

describe('assertAdminRowKeepsAccess', () => {
  // Managing users and system roles needs their screens too, so the read scopes
  // the System area's Users and Roles screens ask are kept as well
  test('the lockout scopes are system:admin, system:system-roles:manage, system:users:manage, system:roles:read and system:users:read', () => {
    expect([...ADMIN_LOCKOUT_SCOPES].sort()).toEqual(
      [
        system.admin,
        system.systemRoles.manage,
        system.users.manage,
        system.roles.read,
        system.users.read,
      ].sort(),
    );
  });

  test.each(ADMIN_LOCKOUT_SCOPES)('refuses an ADMIN row without %s, naming it', (missing) => {
    const scopes = ADMIN_SYSTEM_SCOPES.filter((scope) => scope !== missing);
    expect(() => assertAdminRowKeepsAccess(scopes)).toThrow(AdminRowLockoutError);
    expect(() => assertAdminRowKeepsAccess(scopes)).toThrow(missing);
  });

  test('accepts the explicit list, and any row holding the three; the code default holds them, so deleting the row is safe', () => {
    expect(() => assertAdminRowKeepsAccess([...ADMIN_SYSTEM_SCOPES])).not.toThrow();
    expect(() => assertAdminRowKeepsAccess([...ADMIN_LOCKOUT_SCOPES])).not.toThrow();
    for (const scope of ADMIN_LOCKOUT_SCOPES) expect(ADMIN_SYSTEM_SCOPES).toContain(scope);
  });

  test('names every missing scope at once', () => {
    try {
      assertAdminRowKeepsAccess(['app:works:feature']);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AdminRowLockoutError);
      expect((error as AdminRowLockoutError).missing.sort()).toEqual(
        [...ADMIN_LOCKOUT_SCOPES].sort(),
      );
    }
  });
});

describe('mayDisableUser', () => {
  const config = testConfig();
  const target = (system_role: SystemRole, id = 'target') => ({ id, system_role });

  test('platform admin → ADMIN false; → SYSTEM_SERVICE false; → the service account false; → USER true', () => {
    const actor = users.platformAdmin();
    expect(mayDisableUser(actor, target(SystemRole.ADMIN), config)).toBe(false);
    expect(mayDisableUser(actor, target(SystemRole.SYSTEM_SERVICE), config)).toBe(false);
    expect(mayDisableUser(actor, target(SystemRole.USER, TEST_IDS.serviceAccount), config)).toBe(
      false,
    );
    expect(mayDisableUser(actor, target(SystemRole.USER), config)).toBe(true);
    expect(mayDisableUser(actor, target(SystemRole.SERVICE), config)).toBe(true);
  });

  test('a system admin (legacy row) and an explicit admin → ADMIN, SYSTEM_SERVICE and the service account true', () => {
    for (const actor of [users.systemAdmin(), users.explicitAdmin()]) {
      expect(mayDisableUser(actor, target(SystemRole.ADMIN), config)).toBe(true);
      expect(mayDisableUser(actor, target(SystemRole.SYSTEM_SERVICE), config)).toBe(true);
      expect(mayDisableUser(actor, target(SystemRole.USER, TEST_IDS.serviceAccount), config)).toBe(
        true,
      );
    }
  });

  test('an actor holding system:users:manage without system:admin (no bypass) → ADMIN true; without it → false', () => {
    const holder = makeUser({
      system_role: SystemRole.ADMIN,
      system_scopes: ADMIN_SYSTEM_SCOPES.filter((s) => s !== system.admin),
    });
    expect(mayDisableUser(holder, target(SystemRole.ADMIN), config)).toBe(true);
    const without = makeUser({
      system_role: SystemRole.ADMIN,
      system_scopes: ADMIN_SYSTEM_SCOPES.filter(
        (s) => s !== system.admin && s !== system.users.manage,
      ),
    });
    expect(mayDisableUser(without, target(SystemRole.ADMIN), config)).toBe(false);
    expect(mayDisableUser(without, target(SystemRole.USER), config)).toBe(true);
  });

  describe('a system admin whose ADMIN row lacks system:users:manage (general: scopes)', () => {
    const records: AuthzShadowRecord[] = [];
    beforeEach(() => {
      records.length = 0;
      setAuthzShadowSink((record) => records.push(record));
    });
    afterEach(() => {
      setAuthzShadowSink(null);
      noteAuthzRequest(
        undefined,
        new Request(`${TEST_IDS.origin}/`),
        testConfig({ api: { authzShadow: 'off' } }),
      );
    });

    test('passes today through the bypass, the shadow records admin_bypass for the scope, and authorize() refuses it', () => {
      const actor = users.systemAdminWithout(system.users.manage);
      noteAuthzRequest(
        actor,
        new Request(`${TEST_IDS.origin}/app/platform/users`, { method: 'POST' }),
        testConfig({ api: { authzShadow: 'log' } }),
      );
      // today (api.authzEnforce bypass): allowed, as for every system admin
      expect(mayDisableUser(actor, target(SystemRole.ADMIN), config)).toBe(true);
      expect(records).toContainEqual(
        expect.objectContaining({
          reason: 'admin_bypass',
          scope: system.users.manage,
          legacy: true,
          authorize: false,
        }),
      );
      // what general: scopes mode answers: the explicit grants do not hold it
      expect(
        decide(principalForUser(actor), system.users.manage, { kind: 'platform' }).allowed,
      ).toBe(false);
      expect(
        decide(principalForUser(users.explicitAdmin()), system.users.manage, { kind: 'platform' })
          .allowed,
      ).toBe(true);
    });
  });
});
