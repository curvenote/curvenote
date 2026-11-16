// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, userHasWorkScope } = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn() },
  userHasWorkScope: vi.fn(),
}));

vi.mock('../../prisma.server.js', () => ({ getPrismaClient: async () => prisma }));
vi.mock('../../scopes.helpers.server.js', () => ({ userHasWorkScope }));

import { dbSetWorkArchived, setArchived } from './archive.server.js';

function fakeTx(count: number) {
  return {
    work: { updateMany: vi.fn(async () => ({ count })) },
    activity: { create: vi.fn(async () => ({ id: 'act_new' })) },
  };
}

function useTx(tx: ReturnType<typeof fakeTx>) {
  prisma.$transaction.mockImplementation(async (write: (client: unknown) => unknown) => write(tx));
}

const ctx = {
  user: { id: 'u_maria' },
  trackEvent: vi.fn(async () => undefined),
} as never as Parameters<typeof setArchived>[0] & { trackEvent: ReturnType<typeof vi.fn> };

describe('dbSetWorkArchived', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('archives a work that is not archived and records who did it', async () => {
    const tx = fakeTx(1);
    useTx(tx);

    await expect(dbSetWorkArchived('w_1', true, 'u_maria')).resolves.toBe(true);

    expect(tx.work.updateMany).toHaveBeenCalledWith({
      where: { id: 'w_1', archived: false },
      data: expect.objectContaining({ archived: true }),
    });
    expect(tx.activity.create).toHaveBeenCalledOnce();
    expect(tx.activity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          activity_by_id: 'u_maria',
          activity_type: 'WORK_ARCHIVED',
          work_id: 'w_1',
        }),
      }),
    );
  });

  it('unarchives a work that is archived', async () => {
    const tx = fakeTx(1);
    useTx(tx);

    await expect(dbSetWorkArchived('w_1', false, 'u_maria')).resolves.toBe(true);

    expect(tx.work.updateMany).toHaveBeenCalledWith({
      where: { id: 'w_1', archived: true },
      data: expect.objectContaining({ archived: false }),
    });
    expect(tx.activity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ activity_type: 'WORK_UNARCHIVED' }),
      }),
    );
  });

  it('records nothing when the work is already in that state', async () => {
    const tx = fakeTx(0);
    useTx(tx);

    await expect(dbSetWorkArchived('w_1', true, 'u_maria')).resolves.toBe(false);

    expect(tx.activity.create).not.toHaveBeenCalled();
  });
});

describe('setArchived', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userHasWorkScope.mockReturnValue(true);
  });

  it('refuses a user without work:archive and changes nothing', async () => {
    userHasWorkScope.mockReturnValue(false);

    await expect(setArchived(ctx, 'w_1', true)).rejects.toMatchObject({ status: 403 });

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(ctx.trackEvent).not.toHaveBeenCalled();
  });

  it('sends the event when the work changed', async () => {
    useTx(fakeTx(1));

    await expect(setArchived(ctx, 'w_1', true)).resolves.toBe(true);

    expect(ctx.trackEvent).toHaveBeenCalledWith('Work Archived', { workId: 'w_1' });
  });

  it('sends no event for a repeat request', async () => {
    useTx(fakeTx(0));

    await expect(setArchived(ctx, 'w_1', true)).resolves.toBe(false);

    expect(ctx.trackEvent).not.toHaveBeenCalled();
  });

  it('still succeeds when the event fails, because the work has already changed', async () => {
    useTx(fakeTx(1));
    ctx.trackEvent.mockRejectedValueOnce(new Error('segment is down'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(setArchived(ctx, 'w_1', true)).resolves.toBe(true);

    consoleError.mockRestore();
  });
});
