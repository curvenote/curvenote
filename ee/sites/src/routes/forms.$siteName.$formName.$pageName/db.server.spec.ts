// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: vi.fn(async () => ({
    object: {
      findUnique: h.findUnique,
      updateMany: h.updateMany,
    },
  })),
}));

import { updateDraftObjectField } from './db.server.js';

const DRAFT_ID = '0198a1b2-0000-7000-8000-0000000000d1';
const OWNER_ID = 'user-owner';
const OTHER_USER_ID = 'user-other';

function draft(created_by_id: string | null, occ = 3) {
  return {
    data: { title: 'Before' },
    occ,
    created_by_id,
  };
}

describe('updateDraftObjectField', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.findUnique.mockResolvedValue(draft(null));
    h.updateMany.mockResolvedValue({ count: 1 });
  });

  it('claims and updates an ownerless draft for a signed-in caller in one write', async () => {
    await expect(updateDraftObjectField(DRAFT_ID, 'title', 'After', OWNER_ID)).resolves.toBe(true);

    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: DRAFT_ID,
          occ: 3,
          OR: [{ created_by_id: null }, { created_by_id: OWNER_ID }],
        }),
        data: expect.objectContaining({
          created_by_id: OWNER_ID,
          occ: { increment: 1 },
          data: expect.objectContaining({ title: 'After' }),
        }),
      }),
    );
  });

  it("returns false without writing another user's draft", async () => {
    h.findUnique.mockResolvedValue(draft(OWNER_ID));

    await expect(updateDraftObjectField(DRAFT_ID, 'title', 'After', OTHER_USER_ID)).resolves.toBe(
      false,
    );
    expect(h.updateMany).not.toHaveBeenCalled();
  });

  it('retries an OCC conflict and writes when a retry succeeds', async () => {
    h.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });

    await expect(updateDraftObjectField(DRAFT_ID, 'title', 'After', OWNER_ID, 2)).resolves.toBe(
      true,
    );
    expect(h.updateMany).toHaveBeenCalledTimes(2);
  });
});
