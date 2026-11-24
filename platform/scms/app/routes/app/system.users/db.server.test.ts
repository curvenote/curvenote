/* eslint-disable import/no-extraneous-dependencies */
/**
 * A change of a user's system role runs in one transaction: the active admin
 * rows are locked, the last active admin cannot be demoted, the row is updated, and ROLE_ASSIGNED
 * { user_id, data: { system_role: true, from, to } } is written.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import type * as ScmsServer from '@curvenote/scms-server';

const { prisma, tx, rows } = vi.hoisted(() => {
  const userRows: { id: string; system_role: string; disabled?: boolean }[] = [];
  const txClient = {
    $queryRaw: vi.fn(async () =>
      userRows.filter((r) => r.system_role === 'ADMIN' && !r.disabled).map(({ id }) => ({ id })),
    ),
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = userRows.find((r) => r.id === where.id);
        return row ? { ...row } : null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: any }) => {
        const row = userRows.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return { ...row };
      }),
    },
    activity: { create: vi.fn(async (_args: unknown) => ({ id: 'activity-1' })) },
  };
  return {
    rows: userRows,
    tx: txClient,
    prisma: {
      $transaction: vi.fn(async (fn: (t: typeof txClient) => Promise<unknown>) => fn(txClient)),
    },
  };
});

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return { ...actual, getPrismaClient: vi.fn(async () => prisma) };
});

import { LastAdminError } from '@curvenote/scms-server';
import { dbUpdateUserSystemRole } from './db.server';

describe('dbUpdateUserSystemRole', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rows.length = 0;
  });

  it('writes one ROLE_ASSIGNED row with from and to, by the actor, in the transaction', async () => {
    rows.push({ id: 'a', system_role: 'ADMIN' }, { id: 'b', system_role: 'ADMIN' });
    const user = await dbUpdateUserSystemRole('actor', 'b', SystemRole.USER);
    expect(user).toMatchObject({ id: 'b', system_role: SystemRole.USER });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.activity.create).toHaveBeenCalledTimes(1);
    expect(tx.activity.create.mock.calls[0][0]).toMatchObject({
      data: {
        activity_by_id: 'actor',
        activity_type: 'ROLE_ASSIGNED',
        user_id: 'b',
        data: { system_role: true, from: 'ADMIN', to: 'USER' },
      },
    });
  });

  it('refuses to demote the last active admin, and writes nothing', async () => {
    rows.push(
      { id: 'a', system_role: 'ADMIN' },
      { id: 'off', system_role: 'ADMIN', disabled: true },
    );
    await expect(dbUpdateUserSystemRole('actor', 'a', SystemRole.USER)).rejects.toBeInstanceOf(
      LastAdminError,
    );
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.activity.create).not.toHaveBeenCalled();
  });

  it('refuses an invalid role before the transaction', async () => {
    await expect(dbUpdateUserSystemRole('actor', 'a', 'SUPERADMIN')).rejects.toThrow(
      'Invalid system role',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
