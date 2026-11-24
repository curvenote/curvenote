/* eslint-disable import/no-extraneous-dependencies */
/**
 * Against the test database: a change of a user's system role writes exactly
 * one ROLE_ASSIGNED row, and the last active admin can be neither demoted nor disabled, even while
 * another transaction is demoting the other admin at the same moment.
 *
 * The test makes its own admins and, while a case runs, disables every other active admin so the
 * two it made are the last; each is put back after.
 */
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { Client } from 'pg';
import { SystemRole } from '@curvenote/scms-db';
import { LastAdminError, getPrismaClient } from '@curvenote/scms-server';
import { dbUpdateUserSystemRole } from '../../../app/routes/app/system.users/db.server';
import {
  dbRejectUser,
  dbToggleUserDisabled,
} from '../../../app/routes/app/platform.users/db.server';

const SERVICE_ACCOUNT_ID = '018b9034-d660-7a20-9135-5794c1eb0bfb';
const A = 'system-role-audit-admin-a';
const B = 'system-role-audit-admin-b';
const NOW = '2026-01-01T00:00:00.000Z';

let others: string[] = [];

async function prisma() {
  return getPrismaClient();
}

async function makeAdmins() {
  const db = await prisma();
  for (const id of [A, B]) {
    await db.user.upsert({
      where: { id },
      create: {
        id,
        date_created: NOW,
        date_modified: NOW,
        display_name: `Audit test ${id}`,
        system_role: SystemRole.ADMIN,
      },
      update: { system_role: SystemRole.ADMIN, disabled: false, pending: false },
    });
  }
  // the two test admins are the last active ones while a case runs
  const active = await db.user.findMany({
    where: {
      system_role: SystemRole.ADMIN,
      disabled: false,
      pending: false,
      id: { notIn: [A, B] },
    },
    select: { id: true },
  });
  others = active.map((u) => u.id);
  await db.user.updateMany({ where: { id: { in: others } }, data: { disabled: true } });
}

async function restore() {
  const db = await prisma();
  if (others.length > 0) {
    await db.user.updateMany({ where: { id: { in: others } }, data: { disabled: false } });
  }
  others = [];
  await db.activity.deleteMany({ where: { user_id: { in: [A, B] } } });
  await db.user.deleteMany({ where: { id: { in: [A, B] } } });
}

async function roleOf(id: string) {
  const db = await prisma();
  return (await db.user.findUniqueOrThrow({ where: { id }, select: { system_role: true } }))
    .system_role;
}

async function auditFor(id: string) {
  const db = await prisma();
  return db.activity.findMany({
    where: { user_id: id, activity_type: 'ROLE_ASSIGNED' },
    select: { activity_by_id: true, data: true },
  });
}

beforeAll(async () => {
  await restore();
});

afterEach(async () => {
  await restore();
});

afterAll(async () => {
  await restore();
});

describe('system role changes on the database', () => {
  test('a real role change writes exactly one ROLE_ASSIGNED row with data.system_role = true', async () => {
    await makeAdmins();
    await dbUpdateUserSystemRole(SERVICE_ACCOUNT_ID, B, SystemRole.USER);
    expect(await roleOf(B)).toBe(SystemRole.USER);
    const audit = await auditFor(B);
    expect(audit).toEqual([
      {
        activity_by_id: SERVICE_ACCOUNT_ID,
        data: { system_role: true, from: SystemRole.ADMIN, to: SystemRole.USER },
      },
    ]);
  });

  test('the last active admin can be neither demoted nor disabled', async () => {
    await makeAdmins();
    await dbUpdateUserSystemRole(SERVICE_ACCOUNT_ID, B, SystemRole.USER);
    await expect(
      dbUpdateUserSystemRole(SERVICE_ACCOUNT_ID, A, SystemRole.USER),
    ).rejects.toBeInstanceOf(LastAdminError);
    await expect(dbToggleUserDisabled(A, true, SERVICE_ACCOUNT_ID)).rejects.toBeInstanceOf(
      LastAdminError,
    );
    expect(await roleOf(A)).toBe(SystemRole.ADMIN);
    expect(await auditFor(A)).toEqual([]);
  });

  // The may-disable guard is decided inside the transaction that writes, on the row read
  // there (locked), so a role change committed meanwhile cannot slip past it
  test('the may-disable guard runs inside the toggle transaction, on the target as locked there', async () => {
    await makeAdmins();
    const seen: unknown[] = [];
    await expect(
      dbToggleUserDisabled(B, true, SERVICE_ACCOUNT_ID, (target: unknown) => {
        seen.push(target);
        return false;
      }),
    ).rejects.toThrow();
    expect(seen).toEqual([{ id: B, system_role: SystemRole.ADMIN }]);
    const db = await prisma();
    expect((await db.user.findUniqueOrThrow({ where: { id: B } })).disabled).toBe(false);
    expect(await db.activity.count({ where: { user_id: B, activity_type: 'USER_DISABLED' } })).toBe(
      0,
    );
  });

  // Rejecting disables the user, so the may-disable guard runs there too
  test('the may-disable guard runs inside the reject transaction, and a refusal writes nothing', async () => {
    await makeAdmins();
    const db = await prisma();
    await db.user.update({ where: { id: B }, data: { ready_for_approval: true } });
    await expect(dbRejectUser(B, SERVICE_ACCOUNT_ID, () => false)).rejects.toThrow();
    const row = await db.user.findUniqueOrThrow({ where: { id: B } });
    expect(row.disabled).toBe(false);
    expect(row.pending).toBe(false);
    expect(await db.activity.count({ where: { user_id: B, activity_type: 'USER_REJECTED' } })).toBe(
      0,
    );
  });

  test('while another transaction demotes one of the last two admins, demoting the other waits and is refused', async () => {
    await makeAdmins();
    const other = new Client({ connectionString: process.env.DATABASE_URL });
    await other.connect();
    try {
      // T1: lock the active admins as the guard does, and demote A, but do not commit yet
      await other.query('BEGIN');
      await other.query(
        `SELECT id FROM "User" WHERE system_role = 'ADMIN' AND disabled = false AND pending = false ORDER BY id FOR UPDATE`,
      );
      await other.query(`UPDATE "User" SET system_role = 'USER' WHERE id = $1`, [A]);
      // T2: the real change for B blocks on T1's locks
      const second = dbUpdateUserSystemRole(SERVICE_ACCOUNT_ID, B, SystemRole.USER).then(
        () => 'demoted',
        (error) => (error instanceof LastAdminError ? 'refused' : String(error)),
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
      await other.query('COMMIT');
      expect(await second).toBe('refused');
    } finally {
      await other.query('ROLLBACK').catch(() => {});
      await other.end();
    }
    expect(await roleOf(A)).toBe(SystemRole.USER);
    expect(await roleOf(B)).toBe(SystemRole.ADMIN);
    expect(await auditFor(B)).toEqual([]);
  });
});
