/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { listDraftsInProgress, hardDelete, countOtherDrafts } = vi.hoisted(() => ({
  listDraftsInProgress: vi.fn(),
  hardDelete: vi.fn(),
  countOtherDrafts: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({
  dangerouslyHardDeleteDraftSubmissionVersions: hardDelete,
  getPrismaClient: async () => ({ submissionVersion: { count: countOtherDrafts } }),
}));
vi.mock('./startFromScratch.server', () => ({ listDraftsInProgress }));

import { deleteAllDraftsInProgress, deleteDraftInProgress } from './deleteDrafts.server';

const ctx = { user: { id: 'u_maria' } } as never;
const fgfr = { workId: 'w_fgfr', submissionVersionId: 'sv_fgfr' };
const coral = { workId: 'w_coral', submissionVersionId: 'sv_coral' };

describe('deleteDraftInProgress', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listDraftsInProgress.mockResolvedValue([fgfr, coral]);
    hardDelete.mockResolvedValue(undefined);
    countOtherDrafts.mockResolvedValue(0);
  });

  it("deletes only the author's draft on the site, and its work while the work is still a draft", async () => {
    const result = await deleteDraftInProgress(ctx, 'test-site', 'w_fgfr');
    expect(result).toEqual({ ok: true });

    expect(listDraftsInProgress).toHaveBeenCalledWith(ctx, 'test-site');
    expect(hardDelete).toHaveBeenCalledWith(ctx, 'test-site', 'w_fgfr', 'u_maria', {
      deleteDraftWorkVersions: true,
      submissionVersionId: 'sv_fgfr',
    });
  });

  it('looks for any other draft on the work and site, whoever started it', async () => {
    await deleteDraftInProgress(ctx, 'test-site', 'w_fgfr');

    expect(countOtherDrafts).toHaveBeenCalledWith({
      where: {
        status: 'DRAFT',
        id: { not: 'sv_fgfr' },
        submission: { work_id: 'w_fgfr', site: { name: 'test-site' } },
      },
    });
  });

  it('refuses, and deletes nothing, when the work has another draft on the site', async () => {
    countOtherDrafts.mockResolvedValue(1);

    const result = await deleteDraftInProgress(ctx, 'test-site', 'w_fgfr');
    expect(result).toEqual({
      ok: false,
      status: 409,
      message: 'This work has another draft on this site, so it can only be deleted from its page',
    });
    expect(hardDelete).not.toHaveBeenCalled();
  });

  it('refuses a work that is not one of her drafts in progress on the site, and deletes nothing', async () => {
    const result = await deleteDraftInProgress(ctx, 'test-site', 'w_someone_else');
    expect(result).toEqual({
      ok: false,
      status: 404,
      message: 'Draft submission not found',
    });
    expect(hardDelete).not.toHaveBeenCalled();
  });
});

describe('deleteAllDraftsInProgress', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listDraftsInProgress.mockResolvedValue([fgfr, coral]);
    hardDelete.mockResolvedValue(undefined);
    countOtherDrafts.mockResolvedValue(0);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('deletes every draft in progress on the site and counts them', async () => {
    const result = await deleteAllDraftsInProgress(ctx, 'test-site');
    expect(result).toEqual({ deleted: 2, failed: 0 });

    expect(hardDelete.mock.calls.map((call) => call[2])).toEqual(['w_fgfr', 'w_coral']);
  });

  it('carries on past a draft that fails to delete, and counts it', async () => {
    hardDelete.mockImplementation(async (_ctx, _site, workId: string) => {
      if (workId === 'w_fgfr') {
        throw new Error('connection reset');
      }
    });

    const result = await deleteAllDraftsInProgress(ctx, 'test-site');
    expect(result).toEqual({ deleted: 1, failed: 1 });
  });

  it('leaves a work that has another draft on the site, and counts it as not deleted', async () => {
    countOtherDrafts.mockImplementation(async ({ where }) => (where.id.not === 'sv_fgfr' ? 1 : 0));

    const result = await deleteAllDraftsInProgress(ctx, 'test-site');
    expect(result).toEqual({ deleted: 1, failed: 1 });
    expect(hardDelete.mock.calls.map((call) => call[2])).toEqual(['w_coral']);
  });
});
