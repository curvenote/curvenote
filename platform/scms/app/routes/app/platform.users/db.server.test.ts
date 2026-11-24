/* eslint-disable import/no-extraneous-dependencies */
/**
 * Disabling a user runs the last-admin check in the transaction that writes, so
 * the last active admin cannot be disabled, even by two requests at once.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsServer from '@curvenote/scms-server';

const { prisma, tx, rows, calls } = vi.hoisted(() => {
  const userRows: { id: string; system_role: string; disabled?: boolean }[] = [];
  const callLog: string[] = [];
  const txClient = {
    $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
      callLog.push(`lock:${/FOR UPDATE/.test(strings.join('?'))}`);
      return userRows
        .filter((r) => r.system_role === 'ADMIN' && !r.disabled)
        .map(({ id }) => ({ id }));
    }),
    user: {
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: any }) => {
        callLog.push('update');
        const row = userRows.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return { ...row, email: 'not-logged', display_name: 'x' };
      }),
    },
    activity: { create: vi.fn(async () => ({ id: 'activity-1' })) },
  };
  return {
    rows: userRows,
    tx: txClient,
    calls: callLog,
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
import { dbToggleUserDisabled } from './db.server';

describe('dbToggleUserDisabled', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rows.length = 0;
    calls.length = 0;
  });

  it('refuses to disable the last active admin, and writes nothing', async () => {
    rows.push({ id: 'a', system_role: 'ADMIN' }, { id: 'u', system_role: 'USER' });
    await expect(dbToggleUserDisabled('a', true, 'actor')).rejects.toBeInstanceOf(LastAdminError);
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.activity.create).not.toHaveBeenCalled();
  });

  it('disables one of two active admins: the lock comes before the update, in one transaction', async () => {
    rows.push({ id: 'a', system_role: 'ADMIN' }, { id: 'b', system_role: 'ADMIN' });
    await dbToggleUserDisabled('a', true, 'actor');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['lock:true', 'update']);
    expect(tx.activity.create).toHaveBeenCalledTimes(1);
  });

  it('enabling needs no check', async () => {
    rows.push({ id: 'a', system_role: 'ADMIN', disabled: true });
    await dbToggleUserDisabled('a', false, 'actor');
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.user.update).toHaveBeenCalledTimes(1);
  });
});
