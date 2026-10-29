// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteContextWithUser } from '@curvenote/scms-server';
import { getPrismaClient, userHasSiteScope } from '@curvenote/scms-server';
import { dbAddKindToCollection } from '../../backend/collectionKinds.db.server.js';
import { actionSetKind } from './actionHelpers.server.js';

vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: vi.fn(),
  userHasSiteScope: vi.fn(),
}));

vi.mock('../../backend/collectionKinds.db.server.js', () => ({
  dbAddKindToCollection: vi.fn(),
}));

const SUBMISSION_ID = 'submission-1';
const COLLECTION_ID = '0198a1b2-0000-7000-8000-000000000001';
const RESEARCH_ID = '0198a1b2-0000-7000-8000-000000000003';
const POST_ID = '0198a1b2-0000-7000-8000-000000000002';

const ctx = {
  site: { id: 'site-a', name: 'science' },
  user: { id: 'user-1' },
  trackEvent: vi.fn(),
  analytics: { flush: vi.fn() },
} as unknown as SiteContextWithUser;

type Rejection = { data: { error: string }; init?: { status: number } };

function formWith(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

const inArticles = { collections: [{ id: 'kic-1' }] };
const notInArticles = { collections: [] };

describe('actionSetKind', () => {
  const tx = { submission: { update: vi.fn() } };
  const prisma = {
    submissionKind: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPrismaClient).mockResolvedValue(prisma as never);
    prisma.submissionKind.findFirst.mockResolvedValue(inArticles);
    prisma.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
    tx.submission.update.mockResolvedValue({ kind: { id: POST_ID, name: 'Post' } });
    vi.mocked(userHasSiteScope).mockReturnValue(true);
  });

  it('refuses a kind of another site and writes nothing', async () => {
    prisma.submissionKind.findFirst.mockResolvedValue(null);
    const form = formWith({ kind_id: POST_ID, collection_id: COLLECTION_ID });
    const result = (await actionSetKind(ctx, SUBMISSION_ID, form)) as Rejection;
    expect(prisma.submissionKind.findFirst).toHaveBeenCalledWith({
      where: { id: POST_ID, site_id: 'site-a' },
      select: { collections: { where: { collection_id: COLLECTION_ID }, select: { id: true } } },
    });
    expect(result.init?.status).toBe(404);
    expect(result.data).toEqual({ error: 'Submission kind not found.' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('changes the kind only while the submission is still in the collection of the site', async () => {
    const form = formWith({ kind_id: POST_ID, collection_id: COLLECTION_ID });
    const result = await actionSetKind(ctx, SUBMISSION_ID, form);
    expect(tx.submission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: SUBMISSION_ID, site_id: 'site-a', collection_id: COLLECTION_ID },
        data: expect.objectContaining({ kind_id: POST_ID }),
      }),
    );
    expect(vi.mocked(dbAddKindToCollection)).not.toHaveBeenCalled();
    expect(result).toEqual({ kindName: 'Post', kindId: POST_ID });
  });

  describe('allowing the kind in the collection', () => {
    const allowForm = formWith({
      kind_id: RESEARCH_ID,
      collection_id: COLLECTION_ID,
      allow_in_collection: 'true',
    });

    beforeEach(() => {
      prisma.submissionKind.findFirst.mockResolvedValue(notInArticles);
      tx.submission.update.mockResolvedValue({
        kind: { id: RESEARCH_ID, name: 'Research Article' },
      });
    });

    it('adds the kind to the collection and updates the submission in one transaction', async () => {
      const result = await actionSetKind(ctx, SUBMISSION_ID, allowForm);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(vi.mocked(dbAddKindToCollection)).toHaveBeenCalledWith(tx, {
        kindId: RESEARCH_ID,
        collectionId: COLLECTION_ID,
        userId: 'user-1',
      });
      expect(result).toEqual({ kindName: 'Research Article', kindId: RESEARCH_ID });
    });

    it('answers 409 and allows nothing when the submission is no longer in that collection', async () => {
      tx.submission.update.mockRejectedValue(
        Object.assign(new Error('not found'), { code: 'P2025' }),
      );
      const result = (await actionSetKind(ctx, SUBMISSION_ID, allowForm)) as Rejection;
      expect(result.init?.status).toBe(409);
      expect(result.data).toEqual({
        error: 'This submission moved to another collection. Reload the page and try again.',
      });
      expect(vi.mocked(dbAddKindToCollection)).not.toHaveBeenCalled();
      expect(ctx.trackEvent).not.toHaveBeenCalled();
    });

    it('does not add a kind the collection already allows, even when asked to', async () => {
      prisma.submissionKind.findFirst.mockResolvedValue(inArticles);
      await actionSetKind(ctx, SUBMISSION_ID, allowForm);
      expect(vi.mocked(dbAddKindToCollection)).not.toHaveBeenCalled();
      expect(tx.submission.update).toHaveBeenCalledTimes(1);
    });

    it('refuses without permission to update collections and writes nothing', async () => {
      vi.mocked(userHasSiteScope).mockReturnValue(false);
      const result = (await actionSetKind(ctx, SUBMISSION_ID, allowForm)) as Rejection;
      expect(result.init?.status).toBe(403);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
