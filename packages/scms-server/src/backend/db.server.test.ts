// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn() },
}));

vi.mock('./prisma.server.js', () => ({ getPrismaClient: async () => prisma }));
vi.mock('./storage/index.js', () => ({
  Folder: class {},
  StorageBackend: class {
    cdnFromKnownBucket() {
      return 'https://prv.test-cdn.example/';
    }
  },
}));

import { dbCreateDraftFileWork } from './db.server.js';

function fakeTx() {
  return {
    work: {
      create: vi.fn(async () => ({
        id: 'w_new',
        contains: ['files'],
        versions: [{ id: 'wv_new' }],
      })),
    },
    activity: { create: vi.fn(async () => ({ id: 'act_new' })) },
  };
}

const ctx = {
  user: { id: 'u_maria' },
  trackEvent: vi.fn(),
} as never as Parameters<typeof dbCreateDraftFileWork>[0] & {
  trackEvent: ReturnType<typeof vi.fn>;
};

describe('dbCreateDraftFileWork', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('writes in its own transaction and counts the new work when given none', async () => {
    const tx = fakeTx();
    prisma.$transaction.mockImplementation(async (write: (client: unknown) => unknown) =>
      write(tx),
    );

    await dbCreateDraftFileWork(ctx, 'test-site-upload');

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(tx.work.create).toHaveBeenCalledOnce();
    expect(ctx.trackEvent).toHaveBeenCalledWith('Work Created', {
      workId: 'w_new',
      workVersionId: 'wv_new',
      contains: ['files'],
      isDraft: true,
      source: 'test-site-upload',
    });
  });

  it("writes in the caller's transaction and leaves counting the work to the caller", async () => {
    const tx = fakeTx();

    await dbCreateDraftFileWork(ctx, 'test-site-upload', [], { checks: {} }, tx as never);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.work.create).toHaveBeenCalledOnce();
    expect(tx.activity.create).toHaveBeenCalledOnce();
    expect(ctx.trackEvent).not.toHaveBeenCalled();
  });
});
