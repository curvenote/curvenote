// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    $transaction: vi.fn(),
    work: { findMany: vi.fn() },
    workVersion: { findFirst: vi.fn(), findMany: vi.fn() },
    workRelation: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));

vi.mock('../../prisma.server.js', () => ({ getPrismaClient: async () => prisma }));

import {
  dbDeleteWorkRelation,
  dbFindWorkIdsByDoi,
  dbFindWorkRelation,
  dbGetRelationsOfIdentifier,
  dbGetWorkRelations,
  dbUpsertWorkRelation,
} from './relations.server.js';

const edge = { id: 'r_1', type: 'isReviewOf', from_work_id: 'w_review', to_work_id: 'w_preprint' };

describe('dbUpsertWorkRelation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.workRelation.create.mockImplementation(async ({ data }) => data);
    prisma.workRelation.update.mockImplementation(async ({ data }) => ({ ...edge, ...data }));
  });

  it('records the latest finished version of each hosted end', async () => {
    prisma.workRelation.findFirst.mockResolvedValue(null);
    prisma.workVersion.findFirst.mockImplementation(async ({ where }) => ({
      id: `${where.work_id}_v2`,
    }));

    const created = await dbUpsertWorkRelation({
      type: 'isReviewOf',
      from: { workId: 'w_review' },
      to: { workId: 'w_preprint' },
      createdById: 'u_1',
    });

    expect(prisma.workVersion.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { work_id: 'w_preprint', draft: false } }),
    );
    expect(created).toMatchObject({
      type: 'isReviewOf',
      from_work_id: 'w_review',
      from_work_version_id: 'w_review_v2',
      to_work_id: 'w_preprint',
      to_work_version_id: 'w_preprint_v2',
      created_by_id: 'u_1',
    });
  });

  it('keeps explicit versions, including none', async () => {
    prisma.workRelation.findFirst.mockResolvedValue(null);

    const created = await dbUpsertWorkRelation({
      type: 'isReviewOf',
      from: { workId: 'w_review' },
      to: { workId: 'w_preprint' },
      fromWorkVersionId: null,
      toWorkVersionId: 'v_1',
      createdById: 'u_1',
    });

    expect(prisma.workVersion.findFirst).not.toHaveBeenCalled();
    expect(created).toMatchObject({ from_work_version_id: null, to_work_version_id: 'v_1' });
  });

  it('stores an external target by its normalised identifier', async () => {
    prisma.workRelation.findFirst.mockResolvedValue(null);
    prisma.workVersion.findFirst.mockResolvedValue({ id: 'w_preprint_v1' });

    const created = await dbUpsertWorkRelation({
      type: 'isPreprintOf',
      from: { workId: 'w_preprint' },
      to: { identifier: { type: 'doi', value: 'https://doi.org/10.7554/eLife.1' } },
      createdById: 'u_1',
    });

    expect(prisma.workRelation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: 'isPreprintOf',
          from_work_id: 'w_preprint',
          to_work_id: null,
          to_identifier_type: 'doi',
          to_identifier: '10.7554/elife.1',
        },
      }),
    );
    expect(created).toMatchObject({
      to_work_id: null,
      to_work_version_id: null,
      to_identifier: '10.7554/elife.1',
      to_identifier_type: 'doi',
    });
  });

  it('stores a bioRxiv DOI without its version, so the plain DOI finds the edge', async () => {
    prisma.workRelation.findFirst.mockResolvedValue(null);
    prisma.workVersion.findFirst.mockResolvedValue({ id: 'w_review_v1' });

    const created = await dbUpsertWorkRelation({
      type: 'isReviewOf',
      from: { workId: 'w_review' },
      to: { identifier: { type: 'doi', value: '10.1101/2019.12.13.875419v2' } },
      createdById: 'u_1',
    });
    expect(created).toMatchObject({ to_identifier: '10.1101/2019.12.13.875419' });

    prisma.workRelation.findMany.mockResolvedValue([created]);
    const read = await dbGetRelationsOfIdentifier({
      type: 'doi',
      value: '10.1101/2019.12.13.875419',
    });
    expect(read).toEqual([
      expect.objectContaining({
        end: 'to',
        other: { workId: 'w_review', workVersionId: 'w_review_v1' },
      }),
    ]);
  });

  it('returns the existing edge unchanged when the same edge is made again', async () => {
    prisma.workRelation.findFirst.mockResolvedValue(edge);

    await expect(
      dbUpsertWorkRelation({
        type: 'isReviewOf',
        from: { workId: 'w_review' },
        to: { workId: 'w_preprint' },
        createdById: 'u_2',
      }),
    ).resolves.toBe(edge);

    expect(prisma.workRelation.create).not.toHaveBeenCalled();
    expect(prisma.workRelation.update).not.toHaveBeenCalled();
  });

  it('moves an existing edge to versions passed explicitly', async () => {
    prisma.workRelation.findFirst.mockResolvedValue(edge);

    await dbUpsertWorkRelation({
      type: 'isReviewOf',
      from: { workId: 'w_review' },
      to: { workId: 'w_preprint' },
      toWorkVersionId: 'v_3',
      createdById: 'u_1',
    });

    expect(prisma.workRelation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'r_1' },
        data: expect.objectContaining({ to_work_version_id: 'v_3' }),
      }),
    );
  });

  it('returns the winning edge when another request created it first', async () => {
    prisma.workRelation.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(edge);
    prisma.workVersion.findFirst.mockResolvedValue(null);
    prisma.workRelation.create.mockRejectedValue(
      Object.assign(new Error('dup'), { code: 'P2002' }),
    );

    await expect(
      dbUpsertWorkRelation({
        type: 'isReviewOf',
        from: { workId: 'w_review' },
        to: { workId: 'w_preprint' },
        createdById: 'u_1',
      }),
    ).resolves.toBe(edge);
  });

  it('stores an inverse term forward, starting at an external review', async () => {
    prisma.workRelation.findFirst.mockResolvedValue(null);
    prisma.workVersion.findFirst.mockResolvedValue({ id: 'w_preprint_v2' });

    const created = await dbUpsertWorkRelation({
      type: 'hasReview',
      from: { workId: 'w_preprint' },
      to: { identifier: { type: 'doi', value: 'https://doi.org/10.5555/Review.1' } },
      fromWorkVersionId: 'w_preprint_v1',
      createdById: 'u_1',
    });

    expect(prisma.workRelation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: 'isReviewOf',
          from_work_id: null,
          from_identifier_type: 'doi',
          from_identifier: '10.5555/review.1',
          to_work_id: 'w_preprint',
        },
      }),
    );
    expect(prisma.workVersion.findFirst).not.toHaveBeenCalled();
    expect(created).toMatchObject({
      type: 'isReviewOf',
      from_work_id: null,
      from_work_version_id: null,
      from_identifier: '10.5555/review.1',
      from_identifier_type: 'doi',
      to_work_id: 'w_preprint',
      to_work_version_id: 'w_preprint_v1',
    });
  });

  it('refuses a term outside the vocabulary, and an edge with no hosted end', async () => {
    await expect(
      dbUpsertWorkRelation({
        type: 'isFriendOf' as never,
        from: { workId: 'w_1' },
        to: { workId: 'w_2' },
        createdById: 'u_1',
      }),
    ).rejects.toThrow('not a work relation term');
    await expect(
      dbUpsertWorkRelation({
        type: 'isReviewOf',
        from: { identifier: { type: 'doi', value: '10.1/a' } },
        to: { identifier: { type: 'doi', value: '10.1/b' } },
        createdById: 'u_1',
      }),
    ).rejects.toThrow('hosted work at one end');
    expect(prisma.workRelation.create).not.toHaveBeenCalled();
  });

  it('refuses an identifier that isn’t a DOI', async () => {
    await expect(
      dbUpsertWorkRelation({
        type: 'isReviewOf',
        from: { workId: 'w_review' },
        to: { identifier: { type: 'doi', value: 'https://example.org/article' } },
        createdById: 'u_1',
      }),
    ).rejects.toThrow('valid external identifier');
    expect(prisma.workRelation.create).not.toHaveBeenCalled();
  });

  it('refuses an edge from a work to itself or to nothing', async () => {
    await expect(
      dbUpsertWorkRelation({
        type: 'isReviewOf',
        from: { workId: 'w_1' },
        to: { workId: 'w_1' },
        createdById: 'u_1',
      }),
    ).rejects.toThrow('itself');
    await expect(
      dbUpsertWorkRelation({
        type: 'isReviewOf',
        from: { workId: 'w_1' },
        to: { identifier: { type: 'doi', value: ' ' } },
        createdById: 'u_1',
      }),
    ).rejects.toThrow('needs');
    expect(prisma.workRelation.create).not.toHaveBeenCalled();
  });
});

describe('dbUpsertWorkRelation in a transaction', () => {
  const tx = {
    workVersion: { findFirst: vi.fn() },
    workRelation: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('reads and writes through the transaction', async () => {
    tx.workRelation.findFirst.mockResolvedValue(null);
    tx.workVersion.findFirst.mockResolvedValue({ id: 'w_preprint_v1' });
    tx.workRelation.create.mockImplementation(async ({ data }) => data);

    await dbUpsertWorkRelation(
      {
        type: 'isReviewOf',
        from: { workId: 'w_review' },
        to: { workId: 'w_preprint' },
        fromWorkVersionId: 'w_review_v1',
        createdById: 'u_1',
      },
      tx as never,
    );

    expect(tx.workRelation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          from_work_version_id: 'w_review_v1',
          to_work_version_id: 'w_preprint_v1',
        }),
      }),
    );
    expect(prisma.workRelation.findFirst).not.toHaveBeenCalled();
    expect(prisma.workRelation.create).not.toHaveBeenCalled();
  });

  it('fails with the transaction when the same edge is made at once', async () => {
    tx.workRelation.findFirst.mockResolvedValue(null);
    tx.workRelation.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));

    await expect(
      dbUpsertWorkRelation(
        {
          type: 'isReviewOf',
          from: { workId: 'w_review' },
          to: { workId: 'w_preprint' },
          fromWorkVersionId: null,
          toWorkVersionId: null,
          createdById: 'u_1',
        },
        tx as never,
      ),
    ).rejects.toThrow('dup');
    expect(tx.workRelation.findFirst).toHaveBeenCalledTimes(1);
  });
});

describe('dbFindWorkRelation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('finds an edge given by its inverse term, by its stored ends', async () => {
    prisma.workRelation.findFirst.mockResolvedValue(edge);

    await expect(
      dbFindWorkRelation({
        type: 'hasReview',
        from: { identifier: { type: 'doi', value: 'doi:10.1101/2019.12.13.875419' } },
        to: { workId: 'w_review' },
      }),
    ).resolves.toBe(edge);
    expect(prisma.workRelation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: 'isReviewOf',
          from_work_id: 'w_review',
          to_work_id: null,
          to_identifier_type: 'doi',
          to_identifier: '10.1101/2019.12.13.875419',
        },
      }),
    );
  });

  it('refuses an edge that could not be stored', async () => {
    await expect(
      dbFindWorkRelation({
        type: 'isReviewOf',
        from: { workId: 'w_review' },
        to: { identifier: { type: 'doi', value: 'not a doi' } },
      }),
    ).rejects.toThrow('valid external identifier');
    expect(prisma.workRelation.findFirst).not.toHaveBeenCalled();
  });
});

describe('dbDeleteWorkRelation', () => {
  beforeEach(() => vi.resetAllMocks());

  it('only removes an edge with the given work at one end', async () => {
    prisma.workRelation.deleteMany.mockResolvedValue({ count: 0 });

    await expect(dbDeleteWorkRelation('r_1', 'w_other')).resolves.toBe(false);

    expect(prisma.workRelation.deleteMany).toHaveBeenCalledWith({
      where: { id: 'r_1', OR: [{ from_work_id: 'w_other' }, { to_work_id: 'w_other' }] },
    });
  });
});

describe('dbGetWorkRelations', () => {
  beforeEach(() => vi.resetAllMocks());

  const preprint = {
    id: 'w_preprint',
    doi: '10.1101/x',
    versions: [
      { id: 'pv3', date_created: '2026-03-01', draft: false, title: 'Preprint v3' },
      { id: 'pv2', date_created: '2026-02-01', draft: false, title: 'Preprint v2' },
      { id: 'pv1', date_created: '2026-01-01', draft: false, title: 'Preprint v1' },
    ],
  };
  const review = {
    id: 'w_review',
    doi: null,
    versions: [{ id: 'rv1', date_created: '2026-02-10', draft: false, title: 'Review' }],
  };
  const row = {
    id: 'r_1',
    type: 'isReviewOf',
    date_created: '2026-02-10',
    from_work_id: 'w_review',
    from_work_version_id: 'rv1',
    to_work_id: 'w_preprint',
    to_work_version_id: 'pv2',
    from_identifier: null,
    from_identifier_type: null,
    to_identifier: null,
    to_identifier_type: null,
    from_work: review,
    to_work: preprint,
    created_by: { display_name: 'Maria' },
  };

  it('reads an edge from the work it starts at', async () => {
    prisma.workRelation.findMany.mockResolvedValue([row]);

    const [view] = await dbGetWorkRelations('w_review');

    expect(view).toMatchObject({
      end: 'from',
      workVersionId: 'rv1',
      other: {
        workId: 'w_preprint',
        title: 'Preprint v2',
        identifier: '10.1101/x',
        versionNumber: 2,
        latestVersionNumber: 3,
      },
    });
  });

  it('titles the other work by the version on the edge, and counts its finished versions', async () => {
    const withDraft = {
      ...preprint,
      versions: [
        { id: 'pv4', date_created: '2026-04-01', draft: true, title: 'Unpublished v4' },
        ...preprint.versions,
      ],
    };
    prisma.workRelation.findMany.mockResolvedValue([{ ...row, to_work: withDraft }]);

    const [view] = await dbGetWorkRelations('w_review');

    expect(view.other).toMatchObject({
      title: 'Preprint v2',
      versionNumber: 2,
      latestVersionNumber: 3,
    });
  });

  it('reads the same edge from its target', async () => {
    prisma.workRelation.findMany.mockResolvedValue([row]);

    const [view] = await dbGetWorkRelations('w_preprint');

    expect(view).toMatchObject({
      end: 'to',
      workVersionId: 'pv2',
      other: { workId: 'w_review', title: 'Review', versionNumber: 1, latestVersionNumber: 1 },
    });
  });

  it('describes an external target by its identifier', async () => {
    prisma.workRelation.findMany.mockResolvedValue([
      {
        ...row,
        to_work_id: null,
        to_work: null,
        to_identifier: '10.7554/x',
        to_identifier_type: 'doi',
      },
    ]);

    const [view] = await dbGetWorkRelations('w_review');

    expect(view.other).toEqual({
      workId: null,
      title: null,
      identifier: '10.7554/x',
      identifierType: 'doi',
      versionNumber: null,
      latestVersionNumber: null,
    });
  });

  it('describes an external source by its identifier, read from the work it reviews', async () => {
    prisma.workRelation.findMany.mockResolvedValue([
      {
        ...row,
        from_work_id: null,
        from_work: null,
        from_work_version_id: null,
        from_identifier: '10.5555/review.1',
        from_identifier_type: 'doi',
      },
    ]);

    const [view] = await dbGetWorkRelations('w_preprint');

    expect(view).toMatchObject({
      end: 'to',
      other: {
        workId: null,
        identifier: '10.5555/review.1',
        identifierType: 'doi',
        versionNumber: null,
      },
    });
  });
});

describe('dbFindWorkIdsByDoi', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('finds works with the DOI on the work or a version, as written and in lowercase', async () => {
    prisma.work.findMany.mockResolvedValue([{ id: 'w_1' }]);

    await expect(dbFindWorkIdsByDoi('https://doi.org/10.0000/Journal.1')).resolves.toEqual(['w_1']);
    const forms = ['10.0000/journal.1', '10.0000/Journal.1'];
    expect(prisma.work.findMany).toHaveBeenCalledWith({
      where: {
        OR: [{ doi: { in: forms } }, { versions: { some: { doi: { in: forms } } } }],
      },
      select: { id: true },
    });
  });

  it('finds nothing for what is not a DOI, without asking', async () => {
    await expect(dbFindWorkIdsByDoi('not a doi')).resolves.toEqual([]);
    expect(prisma.work.findMany).not.toHaveBeenCalled();
  });
});

describe('dbGetRelationsOfIdentifier', () => {
  const PREPRINT = '10.1101/2019.12.13.875419';
  const stored = (overrides: Record<string, unknown>) => ({
    id: 'r',
    type: 'isReviewOf',
    from_work_id: null,
    from_work_version_id: null,
    from_identifier: null,
    from_identifier_type: null,
    to_work_id: null,
    to_work_version_id: null,
    to_identifier: null,
    to_identifier_type: null,
    ...overrides,
  });

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('reads edges that name the identifier, and edges at its hosted works, from its end', async () => {
    prisma.workRelation.findMany.mockResolvedValue([
      stored({
        id: 'r_review',
        from_work_id: 'w_review',
        from_work_version_id: 'v_review',
        to_identifier_type: 'doi',
        to_identifier: PREPRINT,
      }),
      stored({
        id: 'r_journal',
        type: 'isPreprintOf',
        from_work_id: 'w_preprint',
        to_identifier_type: 'doi',
        to_identifier: '10.1083/jcb.1',
      }),
    ]);

    const views = await dbGetRelationsOfIdentifier(
      { type: 'doi', value: `https://doi.org/${PREPRINT}` },
      ['w_preprint'],
    );

    expect(prisma.workRelation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { from_work_id: null, from_identifier_type: 'doi', from_identifier: PREPRINT },
            { to_work_id: null, to_identifier_type: 'doi', to_identifier: PREPRINT },
            { from_work_id: { in: ['w_preprint'] } },
            { to_work_id: { in: ['w_preprint'] } },
          ],
        },
      }),
    );
    expect(views).toEqual([
      {
        id: 'r_review',
        type: 'isReviewOf',
        term: 'hasReview',
        end: 'to',
        other: { workId: 'w_review', workVersionId: 'v_review' },
      },
      {
        id: 'r_journal',
        type: 'isPreprintOf',
        term: 'isPreprintOf',
        end: 'from',
        other: { identifier: { type: 'doi', value: '10.1083/jcb.1' } },
      },
    ]);
  });

  it('asks nothing for an identifier that is not valid and no hosted works', async () => {
    await expect(dbGetRelationsOfIdentifier({ type: 'doi', value: 'nope' })).resolves.toEqual([]);
    expect(prisma.workRelation.findMany).not.toHaveBeenCalled();
  });
});
