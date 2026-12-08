// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as LinkMetadata from '../loaders/links/metadata.server.js';

const { prisma, relations, registerWorkInTx, queueLinkMetadata } = vi.hoisted(() => ({
  prisma: {
    $transaction: vi.fn(),
    work: { findMany: vi.fn() },
    submissionKind: { findMany: vi.fn() },
    collection: { findMany: vi.fn() },
  },
  relations: {
    dbFindWorkRelation: vi.fn(),
    dbUpsertWorkRelation: vi.fn(),
  },
  registerWorkInTx: vi.fn(),
  queueLinkMetadata: vi.fn(),
}));

vi.mock('../prisma.server.js', () => ({ getPrismaClient: async () => prisma }));
vi.mock('../loaders/works/relations.server.js', () => relations);
vi.mock('./register-work.server.js', () => ({ registerWorkInTx }));
vi.mock('../loaders/links/metadata.server.js', async (importOriginal) => ({
  ...(await importOriginal<typeof LinkMetadata>()),
  queueLinkMetadata,
}));
vi.mock('./auth.server.js', () => ({
  authorizeEtlSite: async () => ({
    auth: { userId: 'u_etl', systemRole: null },
    site: { id: 's_test', name: 'test-site' },
  }),
  verifyEtlBearerUserId: async () => 'u_etl',
}));

import {
  EtlRegisterWorksBodySchema,
  etlRegisterWorks,
  findRegisterWorksProblems,
  resolveRegisterWorkStatus,
  type EtlRegisterWorksBody,
} from './register-works.server.js';

const PREPRINT_DOI = '10.0000/preprint.1';
const request = new Request('https://scms.test/v1/etl/register-works', { method: 'POST' });

function work(ref: string, overrides: Partial<EtlRegisterWorksBody['works'][number]> = {}) {
  return {
    ref,
    key: `test-${ref}-0000`,
    kind: 'Review',
    collection: 'reviews',
    content_hash: `sha256:${ref}`,
    cdn: 'https://cdn.test/',
    cdn_key: `${ref}-cdn-key`,
    title: ref,
    ...overrides,
  };
}

function body(overrides: Partial<EtlRegisterWorksBody> = {}): EtlRegisterWorksBody {
  return {
    site: 'test-site',
    works: [work('review-1', { doi: '10.0000/review.1' }), work('response')],
    relations: [
      {
        type: 'isReviewOf',
        from: { ref: 'review-1' },
        to: { identifier: { type: 'doi', value: PREPRINT_DOI } },
      },
      { type: 'isReplyTo', from: { ref: 'response' }, to: { ref: 'review-1' } },
    ],
    ...overrides,
  };
}

/** A stored work with a key, owned by the ETL user, whose latest version has this hash. */
function storedWork(ref: string, contentHash: string, owned = true) {
  return {
    id: `w_${ref}`,
    key: `test-${ref}-0000`,
    work_users: owned ? [{ id: 'wu' }] : [],
    versions: [{ id: `wv_${ref}`, metadata: { etl: { content_hash: contentHash } } }],
  };
}

describe('EtlRegisterWorksBodySchema', () => {
  it('accepts a body of works and edges', () => {
    expect(EtlRegisterWorksBodySchema.safeParse(body()).success).toBe(true);
  });

  it('accepts a key that starts with a digit, as the CLI’s UUID keys do', () => {
    const result = EtlRegisterWorksBodySchema.safeParse({
      ...body(),
      works: [work('a', { key: '01a03353-eef8-726e-85f6-b5e6d019a490' })],
      relations: [],
    });
    expect(result.success).toBe(true);
  });

  it('refuses a term outside the vocabulary, a key with a slash, and an end that is both', () => {
    const result = EtlRegisterWorksBodySchema.safeParse({
      ...body(),
      works: [work('a', { key: 'test/10.0000/x' })],
      relations: [
        {
          type: 'isFriendOf',
          from: { ref: 'a', identifier: { type: 'doi', value: PREPRINT_DOI } },
          to: { ref: 'a' },
        },
      ],
    });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((issue) => issue.path.join('.'));
    expect(paths).toEqual(
      expect.arrayContaining(['works.0.key', 'relations.0.type', 'relations.0.from']),
    );
  });
});

describe('findRegisterWorksProblems', () => {
  it('finds nothing wrong with a good body', () => {
    expect(findRegisterWorksProblems(body())).toEqual([]);
  });

  it('finds repeated refs and keys, unknown refs, edges with no work, self edges and bad DOIs', () => {
    const problems = findRegisterWorksProblems({
      site: 'test-site',
      works: [work('a', { doi: 'not-a-doi' }), work('a')],
      relations: [
        { type: 'isReviewOf', from: { ref: 'b' }, to: { ref: 'a' } },
        {
          type: 'isPreprintOf',
          from: { identifier: { type: 'doi', value: PREPRINT_DOI } },
          to: { identifier: { type: 'doi', value: '10.1083/jcb.202101022' } },
        },
        { type: 'references', from: { ref: 'a' }, to: { ref: 'a' } },
        {
          type: 'isReviewOf',
          from: { ref: 'a' },
          to: { identifier: { type: 'doi', value: 'nope' } },
        },
        {
          type: 'isReviewOf',
          from: { ref: 'a' },
          to: { identifier: { type: 'uri', value: 'javascript:alert(document.domain)' } },
        },
      ],
    });
    expect(problems).toEqual([
      'work a: not-a-doi is not a DOI',
      'ref a is used for more than one work',
      'key test-a-0000 is used for more than one work',
      'relation 0 (isReviewOf): no work in this call has ref b',
      'relation 1 (isPreprintOf): one end must be a work in this call',
      'relation 2 (references): a work cannot relate to itself',
      'relation 3 (isReviewOf): nope is not a valid doi',
      'relation 4 (isReviewOf): javascript:alert(document.domain) is not a valid uri',
    ]);
  });
});

describe('resolveRegisterWorkStatus', () => {
  it('creates a new work, and versions one only when its content changed', () => {
    expect(resolveRegisterWorkStatus(undefined, 'h1')).toBe('created');
    expect(resolveRegisterWorkStatus({ contentHash: 'h1' }, 'h1')).toBe('unchanged');
    expect(resolveRegisterWorkStatus({ contentHash: 'h0' }, 'h1')).toBe('updated');
    expect(resolveRegisterWorkStatus({ contentHash: null }, 'h1')).toBe('updated');
  });
});

describe('etlRegisterWorks', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation(async (fn) => fn(prisma));
    prisma.submissionKind.findMany.mockResolvedValue([{ name: 'Review' }]);
    prisma.collection.findMany.mockResolvedValue([{ name: 'reviews' }]);
    prisma.work.findMany.mockResolvedValue([]);
    relations.dbFindWorkRelation.mockResolvedValue(null);
    registerWorkInTx.mockImplementation(async (_tx, { input }) => ({
      workId: `w_${input.title}`,
      workVersionId: `wv_${input.title}_new`,
      submissionVersionId: `sv_${input.title}`,
    }));
  });

  it('creates new works by key, with the content hash, and the edges between them', async () => {
    const result = await etlRegisterWorks(request, body());

    expect(registerWorkInTx).toHaveBeenCalledTimes(2);
    expect(registerWorkInTx.mock.calls[1][1]).toMatchObject({
      siteId: 's_test',
      kindName: 'Review',
      collectionName: 'reviews',
      existingWorkId: undefined,
      input: {
        site: 'test-site',
        key: 'test-response-0000',
        doi: undefined,
        cdn_key: 'response-cdn-key',
        work_metadata: { etl: { content_hash: 'sha256:response' } },
      },
    });
    expect(relations.dbUpsertWorkRelation).toHaveBeenCalledWith(
      {
        type: 'isReplyTo',
        from: { workId: 'w_response' },
        to: { workId: 'w_review-1' },
        fromWorkVersionId: 'wv_response_new',
        toWorkVersionId: 'wv_review-1_new',
        createdById: 'u_etl',
      },
      prisma,
    );
    expect(relations.dbUpsertWorkRelation).toHaveBeenCalledWith(
      expect.objectContaining({
        from: { workId: 'w_review-1' },
        to: { identifier: { type: 'doi', value: PREPRINT_DOI } },
        toWorkVersionId: undefined,
      }),
      prisma,
    );
    expect(result).toEqual({
      dry_run: false,
      works: [
        {
          ref: 'review-1',
          key: 'test-review-1-0000',
          status: 'created',
          work_id: 'w_review-1',
          work_version_id: 'wv_review-1_new',
        },
        {
          ref: 'response',
          key: 'test-response-0000',
          status: 'created',
          work_id: 'w_response',
          work_version_id: 'wv_response_new',
        },
      ],
      relations: [
        { type: 'isReviewOf', from: 'review-1', to: `doi:${PREPRINT_DOI}`, status: 'created' },
        { type: 'isReplyTo', from: 'response', to: 'review-1', status: 'created' },
      ],
    });
  });

  it('changes nothing when the same call is sent again', async () => {
    prisma.work.findMany.mockResolvedValue([
      storedWork('review-1', 'sha256:review-1'),
      storedWork('response', 'sha256:response'),
    ]);
    relations.dbFindWorkRelation.mockResolvedValue({ id: 'r_1' });

    const result = await etlRegisterWorks(request, body());

    expect(registerWorkInTx).not.toHaveBeenCalled();
    expect(relations.dbUpsertWorkRelation).not.toHaveBeenCalled();
    expect(result.works.map((w) => [w.status, w.work_version_id])).toEqual([
      ['unchanged', 'wv_review-1'],
      ['unchanged', 'wv_response'],
    ]);
    expect(result.relations.map((r) => r.status)).toEqual(['unchanged', 'unchanged']);
  });

  it('adds a version to a work whose content changed, and makes only the missing edge', async () => {
    prisma.work.findMany.mockResolvedValue([
      storedWork('review-1', 'sha256:old'),
      storedWork('response', 'sha256:response'),
    ]);
    relations.dbFindWorkRelation.mockImplementation(async ({ type }) =>
      type === 'isReviewOf' ? { id: 'r_1' } : null,
    );

    const result = await etlRegisterWorks(request, body());

    expect(registerWorkInTx).toHaveBeenCalledTimes(1);
    expect(registerWorkInTx.mock.calls[0][1]).toMatchObject({ existingWorkId: 'w_review-1' });
    expect(relations.dbUpsertWorkRelation).toHaveBeenCalledTimes(1);
    expect(relations.dbUpsertWorkRelation).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'isReplyTo',
        fromWorkVersionId: 'wv_response',
        toWorkVersionId: 'wv_review-1_new',
      }),
      prisma,
    );
    expect(result.works.map((w) => w.status)).toEqual(['updated', 'unchanged']);
    expect(result.relations.map((r) => r.status)).toEqual(['unchanged', 'created']);
  });

  it('writes nothing in a dry run, and needs no content for it', async () => {
    prisma.work.findMany.mockResolvedValue([storedWork('review-1', 'sha256:review-1')]);
    const dry = body({
      dry_run: true,
      works: body().works.map((w) => ({ ...w, cdn: undefined, cdn_key: undefined })),
    });

    const result = await etlRegisterWorks(request, dry);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(registerWorkInTx).not.toHaveBeenCalled();
    expect(relations.dbUpsertWorkRelation).not.toHaveBeenCalled();
    // The response doesn't exist yet, so its edge can't either: no need to look.
    expect(relations.dbFindWorkRelation).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      dry_run: true,
      works: [
        { ref: 'review-1', status: 'unchanged', work_id: 'w_review-1' },
        { ref: 'response', status: 'created', work_id: null, work_version_id: null },
      ],
      relations: [{ status: 'created' }, { status: 'created' }],
    });
  });

  it('queues the DOIs at the ends of its edges for the link metadata cache, after the commit', async () => {
    prisma.$transaction.mockImplementation(async (run: (tx: unknown) => unknown) => {
      expect(queueLinkMetadata).not.toHaveBeenCalled();
      return run(prisma);
    });

    await etlRegisterWorks(request, body());

    expect(queueLinkMetadata).toHaveBeenCalledTimes(1);
    expect(queueLinkMetadata).toHaveBeenCalledWith([`doi:${PREPRINT_DOI}`], {
      invokedById: 'u_etl',
    });
  });

  it('queues the DOIs in a dry run too, so a harvest that changed nothing still fills the cache', async () => {
    prisma.work.findMany.mockResolvedValue([
      storedWork('review-1', 'sha256:review-1'),
      storedWork('response', 'sha256:response'),
    ]);
    relations.dbFindWorkRelation.mockResolvedValue({ id: 'r_1' });

    await etlRegisterWorks(request, body({ dry_run: true }));

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(queueLinkMetadata).toHaveBeenCalledWith([`doi:${PREPRINT_DOI}`], {
      invokedById: 'u_etl',
    });
  });

  it('still answers when the DOIs cannot be queued', async () => {
    queueLinkMetadata.mockRejectedValueOnce(new Error('queue down'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(etlRegisterWorks(request, body())).resolves.toMatchObject({ dry_run: false });
    expect(error).toHaveBeenCalledWith(
      '[register-works] could not queue link metadata',
      expect.objectContaining({ keys: 1 }),
    );
    error.mockRestore();
  });

  it('queues nothing for edges with no DOI end', async () => {
    await etlRegisterWorks(
      request,
      body({
        relations: [{ type: 'isReplyTo', from: { ref: 'response' }, to: { ref: 'review-1' } }],
      }),
    );
    expect(queueLinkMetadata).not.toHaveBeenCalled();
  });

  it('refuses to create or update a work without content', async () => {
    const noContent = body({ works: [work('review-1', { cdn_key: undefined }), work('response')] });

    await expect(etlRegisterWorks(request, noContent)).rejects.toMatchObject({ status: 400 });
    expect(registerWorkInTx).not.toHaveBeenCalled();
  });

  it('refuses a kind or collection the site does not have', async () => {
    prisma.collection.findMany.mockResolvedValue([]);
    const response = await etlRegisterWorks(request, body()).catch((error) => error);

    expect(response.status).toBe(400);
    expect(await response.text()).toContain('The site has no collection reviews');
  });

  it('refuses a key that belongs to a work someone else owns', async () => {
    prisma.work.findMany.mockResolvedValue([storedWork('review-1', 'sha256:review-1', false)]);

    await expect(etlRegisterWorks(request, body())).rejects.toMatchObject({ status: 403 });
    expect(registerWorkInTx).not.toHaveBeenCalled();
  });

  it('refuses a body with problems before looking anything up', async () => {
    const bad = body({
      relations: [
        {
          type: 'isReviewOf',
          from: { ref: 'review-1' },
          to: { identifier: { type: 'doi', value: 'not a doi' } },
        },
      ],
    });

    await expect(etlRegisterWorks(request, bad)).rejects.toMatchObject({ status: 400 });
    expect(prisma.work.findMany).not.toHaveBeenCalled();
  });
});
