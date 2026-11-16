// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetPrismaClient = vi.fn();
const mockGetOwnedFormDraft = vi.fn();
const mockDbUpdateDraftVersion = vi.fn();

vi.mock('../../../../prisma.server.js', () => ({
  getPrismaClient: () => mockGetPrismaClient(),
}));

vi.mock('./access.server.js', () => ({
  getOwnedFormDraft: (...args: unknown[]) => mockGetOwnedFormDraft(...args),
  dbUpdateDraftVersion: (...args: unknown[]) => mockDbUpdateDraftVersion(...args),
}));

import { saveWorkFields } from './workFields.server.js';

const ctx = { user: { id: 'user-1' } } as never;
const draft = { id: 'sv-1', work_version_id: 'wv-1' };
const wang = { name: 'Wang', email: 'wang@lab.example.edu', affiliations: ['aff1'] };
const zhu = { name: 'Zhu', corresponding: true };
const harvard = { id: 'aff1', name: 'Harvard Medical School' };

function versionAt(occ: number, authors: object[], metadata: object = {}) {
  return {
    title: 'A careful note-taking strategy',
    authors: ['Wang', 'Zhu'],
    author_details: authors,
    metadata: { ...metadata, 'frontmatter.myst': { authors, affiliations: [harvard] } },
    occ,
  };
}

type Versions = { reads?: object[]; writes?: object[][] };

function prismaWithVersion(authors: object[] = [wang, zhu], { reads, writes }: Versions = {}) {
  const calls: string[] = [];
  const pendingReads = reads ?? [versionAt(7, authors)];
  const pendingWrites = writes ?? [[{ id: 'wv-1' }]];
  const findUnique = vi.fn(async () => {
    calls.push('read');
    return pendingReads.length > 1 ? pendingReads.shift() : pendingReads[0];
  });
  const updateManyAndReturn = vi.fn(async () => {
    calls.push('update');
    return pendingWrites.length > 1 ? pendingWrites.shift() : pendingWrites[0];
  });
  mockDbUpdateDraftVersion.mockImplementation(async () => calls.push('lock'));
  const tx = { workVersion: { findUnique, updateManyAndReturn } };
  const prisma = { $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)) };
  mockGetPrismaClient.mockResolvedValue(prisma);
  return { prisma, update: updateManyAndReturn, calls };
}

describe('saveWorkFields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOwnedFormDraft.mockResolvedValue(draft);
  });

  it("writes the phone to the corresponding author of the draft's work version, email or not", async () => {
    const { update } = prismaWithVersion();
    const saved = await saveWorkFields(ctx, {
      submissionVersionId: 'sv-1',
      change: { phone: '+1 617 555 0100' },
    });
    expect(saved).toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'wv-1', occ: 7 },
        data: expect.objectContaining({
          author_details: [wang, { ...zhu, phone: '+1 617 555 0100' }],
        }),
      }),
    );
  });

  it('writes the phone to the corresponding author after reordering the authors in the same save', async () => {
    const wangWithId = { ...wang, id: 'wang' };
    const zhuWithId = { ...zhu, id: 'zhu' };
    const { update } = prismaWithVersion([wangWithId, zhuWithId]);
    await saveWorkFields(ctx, {
      submissionVersionId: 'sv-1',
      change: {
        phone: '+1 617 555 0100',
        authorMetadata: {
          authors: [
            { id: 'zhu', name: 'Zhu', corresponding: true, affiliationIds: [] },
            { id: 'wang', name: 'Wang', email: wang.email, affiliationIds: ['aff1'] },
          ],
          affiliations: [harvard],
        },
      },
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          author_details: [
            expect.objectContaining({ name: 'Zhu', phone: '+1 617 555 0100' }),
            expect.not.objectContaining({ phone: expect.anything() }),
          ],
        }),
      }),
    );
  });

  it('marks the draft as changed before reading the work version, so saves queue up', async () => {
    const { calls } = prismaWithVersion();
    await saveWorkFields(ctx, { submissionVersionId: 'sv-1', change: { license: 'CC0-1.0' } });
    expect(calls).toEqual(['lock', 'read', 'update']);
  });

  it('opens no transaction for an empty change', async () => {
    const { prisma } = prismaWithVersion();
    await saveWorkFields(ctx, { submissionVersionId: 'sv-1', change: {} });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('writes nothing for someone who does not own the draft', async () => {
    const { prisma } = prismaWithVersion();
    mockGetOwnedFormDraft.mockRejectedValue(
      new Error('Only an owner of the work can change this draft'),
    );
    await expect(
      saveWorkFields(ctx, { submissionVersionId: 'sv-1', change: { license: 'CC0-1.0' } }),
    ).rejects.toThrow('Only an owner');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('moves the work version on, so a writer that read it before this save retries', async () => {
    const { update } = prismaWithVersion();
    await saveWorkFields(ctx, { submissionVersionId: 'sv-1', change: { license: 'CC0-1.0' } });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ occ: { increment: 1 } }) }),
    );
  });

  it('writes on top of a version another writer changed after it was read, so their change stays', async () => {
    const analysis = { upload: { analysis: { pages: 12 } } };
    const { update } = prismaWithVersion([wang, zhu], {
      reads: [versionAt(7, [wang, zhu]), versionAt(8, [wang, zhu], analysis)],
      writes: [[], [{ id: 'wv-1' }]],
    });
    const saved = await saveWorkFields(ctx, {
      submissionVersionId: 'sv-1',
      change: { license: 'CC0-1.0' },
    });
    expect(saved).toEqual({ ok: true });
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 'wv-1', occ: 8 },
        data: expect.objectContaining({ metadata: expect.objectContaining(analysis) }),
      }),
    );
  });

  it('asks the author to reload when the work version keeps changing under the save', async () => {
    const { update } = prismaWithVersion([wang, zhu], { writes: [[]] });
    const saved = await saveWorkFields(ctx, {
      submissionVersionId: 'sv-1',
      change: { license: 'CC0-1.0' },
    });
    expect(saved).toEqual({
      ok: false,
      message: 'This work changed while you were saving. Reload the page and try again.',
    });
    expect(update).toHaveBeenCalledTimes(5);
  });
});
