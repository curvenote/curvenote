/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, beforeAll, afterAll, vi } from 'vitest';
import { uuidv7 } from 'uuidv7';
import { Prisma, SiteRole } from '@curvenote/scms-db';
import {
  createSessionToken,
  etlRegisterWorksFromRequest,
  getConfig,
  getPrismaClient,
  links,
  withContext,
} from '@curvenote/scms-server';
import { normalizeWorkRelationIdentifier } from '@curvenote/common';
import { loadRelations } from '../../../app/routes/api/v1.relations/relations.server';
import {
  loadRelationSubjects,
  type LoadRelationSubjectsOptions,
} from '../../../app/routes/api/v1.relations.subjects/subjects.server';
import { createTestData, type TestData } from '../helpers/mocks';

/**
 * `register-works`, `/v1/relations` and `/v1/relations/subjects` against a real database: the works and edges written in one
 * transaction, the database's own constraints on edges, and the public read of them by DOI.
 */

const run = uuidv7().slice(-12);
// A DOI under the prefix whose version suffix (`v2`) is dropped on write and on read.
const PREPRINT = `10.1101/2026.01.01.${run}`;
const REVIEW_DOI = `10.0000/review.${run}`;
const PREPRINT_KEY = `doi:${PREPRINT}`;
/** What the stubbed doi.org says about the preprint; every other DOI is unknown to it. */
const PREPRINT_CSL = {
  type: 'posted-content',
  title: 'The preprint',
  author: [{ given: 'Ada', family: 'Lovelace' }],
  institution: [{ name: 'Example Preprint Server' }],
  posted: { 'date-parts': [[2026, 1, 1]] },
};

/** The FETCH_LINK_METADATA jobs whose payload names this key. */
async function linkJobsFor(key: string) {
  const prisma = await getPrismaClient();
  return prisma.$queryRaw<{ id: string; status: string }[]>(Prisma.sql`
    SELECT id, status FROM "Job"
    WHERE job_type = 'FETCH_LINK_METADATA'
      AND (payload::jsonb -> 'keys') @> jsonb_build_array(${key}::text)
  `);
}

let data: TestData;
let token: string;
let kind: string;
let collection: string;

function body(dryRun = false) {
  const work = (ref: string, title: string, date: string, doi?: string) => ({
    ref,
    date,
    key: `test-${ref}-${run}`,
    ...(doi ? { doi } : {}),
    kind,
    collection,
    content_hash: `sha256:${ref}`,
    cdn: 'https://cdn.test.dev/',
    cdn_key: `${ref}-${run}`,
    title,
  });
  return {
    site: data.siteName,
    ...(dryRun ? { dry_run: true } : {}),
    works: [
      work('review', 'Review #1', '2026-01-10', REVIEW_DOI),
      work('response', 'Author response', '2026-01-20'),
    ],
    relations: [
      {
        type: 'isReviewOf',
        from: { ref: 'review' },
        to: { identifier: { type: 'doi', value: `${PREPRINT}v2` } },
      },
      { type: 'isReplyTo', from: { ref: 'response' }, to: { ref: 'review' } },
      {
        type: 'references',
        from: { ref: 'response' },
        to: { identifier: { type: 'doi', value: PREPRINT } },
      },
    ],
  };
}

async function registerWorks(payload: unknown) {
  const response = await etlRegisterWorksFromRequest(
    new Request('http://localhost/v1/etl/register-works', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  );
  return response.json();
}

/** What `GET /v1/relations?doi=…` answers, as its loader builds it. */
async function relationsOf(asked: string) {
  const request = new Request(`http://localhost/v1/relations?doi=${encodeURIComponent(asked)}`);
  const ctx = await withContext({ request, params: {}, context: {} } as never);
  const doi = normalizeWorkRelationIdentifier('doi', asked);
  expect(doi).not.toBeNull();
  return loadRelations(ctx, doi!, { page: 0, limit: 50, asWritten: asked });
}

/** What `GET /v1/relations/subjects` answers, as its loader builds it. */
async function subjectsOf(query: Partial<LoadRelationSubjectsOptions> & { relation: string }) {
  const request = new Request('http://localhost/v1/relations/subjects');
  const ctx = await withContext({ request, params: {}, context: {} } as never);
  return loadRelationSubjects(ctx, { sort: 'latest_desc', page: 0, limit: 10, ...query });
}

beforeAll(async () => {
  // doi.org is never called: the preprint is known, everything else isn't
  const realFetch = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.startsWith('https://doi.org/')) return realFetch(input, init);
      return url.endsWith(PREPRINT)
        ? new Response(JSON.stringify(PREPRINT_CSL), { status: 200 })
        : new Response(null, { status: 404 });
    }),
  );
  data = await createTestData(SiteRole.ADMIN);
  const prisma = await getPrismaClient();
  // The helper's user is pending; an ETL caller is an active site admin.
  await prisma.user.update({ where: { id: data.userId }, data: { pending: false } });
  const [siteKind, siteCollection, user, config] = await Promise.all([
    prisma.submissionKind.findUniqueOrThrow({ where: { id: data.kindId } }),
    prisma.collection.findUniqueOrThrow({ where: { id: data.collectionId } }),
    prisma.user.findUniqueOrThrow({ where: { id: data.userId } }),
    getConfig(),
  ]);
  kind = siteKind.name;
  collection = siteCollection.name;
  token = createSessionToken(
    user,
    config.api.sessionTokenAudience,
    config.api.sessionTokenIssuer,
    'register-works integration test',
    config.api.tokenConfigUrl,
    config.api.jwtSigningSecret,
  );
});

afterAll(async () => {
  vi.unstubAllGlobals();
  const prisma = await getPrismaClient();
  const jobs = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT id FROM "Job" WHERE job_type = 'FETCH_LINK_METADATA' AND payload::text LIKE ${`%${run}%`}
  `);
  const ids = jobs.map((job) => job.id);
  await prisma.$queryRaw(
    Prisma.sql`SELECT pgmq.delete('job', msg_id) FROM pgmq.q_job WHERE message ->> 'job_id' = ANY(${ids})`,
  );
  await prisma.job.deleteMany({ where: { id: { in: ids } } });
  await prisma.linkMetadata.deleteMany({ where: { key: { contains: run } } });
});

describe('register-works and /v1/relations', () => {
  test('a dry run plans the works and edges and writes nothing', async () => {
    const result = await registerWorks(body(true));

    expect(result.works.map((w: { status: string }) => w.status)).toEqual(['created', 'created']);
    expect(result.relations.map((r: { status: string }) => r.status)).toEqual([
      'created',
      'created',
      'created',
    ]);
    const prisma = await getPrismaClient();
    await expect(
      prisma.work.count({ where: { key: { in: [`test-review-${run}`, `test-response-${run}`] } } }),
    ).resolves.toBe(0);
    // ...but queues the preprint's DOI for the link metadata cache, once for its two edges
    expect(await linkJobsFor(PREPRINT_KEY)).toEqual([
      expect.objectContaining({ status: 'QUEUED' }),
    ]);
  });

  test('registers the works, publishes them and stores each edge once, without the version', async () => {
    const result = await registerWorks(body());
    expect(result.works.map((w: { status: string }) => w.status)).toEqual(['created', 'created']);

    const prisma = await getPrismaClient();
    const workIds = result.works.map((w: { work_id: string }) => w.work_id);
    const edges = await prisma.workRelation.findMany({
      where: { OR: [{ from_work_id: { in: workIds } }, { to_work_id: { in: workIds } }] },
    });
    expect(edges).toHaveLength(3);
    expect(edges.filter((edge) => edge.to_identifier === PREPRINT)).toHaveLength(2);
    await expect(
      prisma.submissionVersion.count({
        where: { work_version: { work_id: { in: workIds } }, status: 'PUBLISHED' },
      }),
    ).resolves.toBe(2);
  });

  test('the same call again changes nothing', async () => {
    const result = await registerWorks(body());

    expect(result.works.map((w: { status: string }) => w.status)).toEqual([
      'unchanged',
      'unchanged',
    ]);
    expect(result.relations.every((r: { status: string }) => r.status === 'unchanged')).toBe(true);
    // The DOI's job hasn't run yet, so it isn't queued again
    expect(await linkJobsFor(PREPRINT_KEY)).toHaveLength(1);
  });

  test('the preprint DOI, with or without a version, lists the review and the response', async () => {
    for (const asked of [PREPRINT, `https://doi.org/${PREPRINT}v3`]) {
      const dto = await relationsOf(asked);
      expect(dto.doi).toBe(PREPRINT);
      expect(dto.work).toBeUndefined();
      expect(dto.external).toMatchObject({
        title: 'The preprint',
        container: 'Example Preprint Server',
      });
      expect(dto.total).toBe(2);
      const byTitle = Object.fromEntries(
        dto.items.map((item) => [
          'work' in item ? item.work.title : item.identifier.value,
          item.relations.map((r) => r.type),
        ]),
      );
      expect(byTitle).toEqual({
        'Review #1': ['hasReview'],
        'Author response': ['isReferencedBy'],
      });
    }
  });

  test('the review DOI finds the review, the preprint it reviews, and the reply to it', async () => {
    const dto = await relationsOf(REVIEW_DOI);

    expect(dto.work?.title).toBe('Review #1');
    expect(dto.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ identifier: { type: 'doi', value: PREPRINT } }),
        expect.objectContaining({ work: expect.objectContaining({ title: 'Author response' }) }),
      ]),
    );
  });

  test('the subjects of hasReview on the site are the preprint, by its DOI, with one review', async () => {
    const dto = await subjectsOf({ relation: 'hasReview', objectSite: data.siteName });

    expect(dto.total).toBe(1);
    expect(dto.items).toEqual([
      expect.objectContaining({
        identifier: { type: 'doi', value: PREPRINT },
        // Fetched within the response's budget, as the queued job hasn't run
        external: {
          title: 'The preprint',
          authors: [{ name: 'Ada Lovelace' }],
          doi: PREPRINT,
          date_published: '2026-01-01',
          container: 'Example Preprint Server',
          type: 'posted-content',
        },
        count: 1,
        latest: '2026-01-10',
        links: expect.objectContaining({ relations: expect.stringContaining('/relations?doi=') }),
      }),
    ]);
  });

  test('the subjects of isReviewOf on the site are the review, as a work', async () => {
    const dto = await subjectsOf({ relation: 'isReviewOf', subjectSite: data.siteName });

    expect(dto.total).toBe(1);
    const [item] = dto.items;
    expect('work' in item && item.work.title).toBe('Review #1');
    // Its only object is the preprint, an identifier, so it sorts by its own date.
    expect(item).toMatchObject({ count: 1, latest: '2026-01-10' });
    expect(item.links.relations).toContain(encodeURIComponent(REVIEW_DOI));
  });

  test('hasReply lists the review, whose reply is on the site; another site lists nothing', async () => {
    const onSite = await subjectsOf({ relation: 'hasReply', objectSite: data.siteName });
    expect(onSite.items.map((item) => 'work' in item && item.work.title)).toEqual(['Review #1']);

    const elsewhere = await subjectsOf({ relation: 'hasReply', objectSite: `none-${run}` });
    expect(elsewhere).toMatchObject({ items: [], total: 0 });
  });

  test('a work that is not published on a public site is not a subject or an object', async () => {
    const prisma = await getPrismaClient();
    await prisma.site.update({ where: { name: data.siteName }, data: { private: true } });
    try {
      for (const query of [
        { relation: 'hasReview', objectSite: data.siteName },
        { relation: 'isReviewOf', subjectSite: data.siteName },
      ]) {
        await expect(subjectsOf(query)).resolves.toMatchObject({ items: [], total: 0 });
      }
    } finally {
      await prisma.site.update({ where: { name: data.siteName }, data: { private: false } });
    }
  });

  test('subjects sort by their newest publication at either end, newest first by default', async () => {
    const later = `10.1101/2026.02.02.${run}`;
    const first = body();
    await registerWorks({
      site: data.siteName,
      works: [
        {
          ...first.works[0],
          ref: 'later',
          key: `test-later-${run}`,
          cdn_key: `later-${run}`,
          date: '2026-02-10',
          doi: undefined,
          title: 'A later review',
        },
      ],
      relations: [
        {
          type: 'hasReview',
          from: { identifier: { type: 'doi', value: later } },
          to: { ref: 'later' },
        },
      ],
    });

    const order = async (sort: LoadRelationSubjectsOptions['sort']) =>
      (await subjectsOf({ relation: 'hasReview', objectSite: data.siteName, sort })).items.map(
        (item) => 'identifier' in item && item.identifier.value,
      );
    await expect(order('latest_desc')).resolves.toEqual([later, PREPRINT]);
    await expect(order('latest_asc')).resolves.toEqual([PREPRINT, later]);

    const paged = await subjectsOf({ relation: 'hasReview', objectSite: data.siteName, limit: 1 });
    expect(paged.total).toBe(2);
    expect(paged.items).toHaveLength(1);
    expect(paged.links.next).toContain('page=1');

    // Past the end there is no row to carry the total, so it is counted on its own.
    const past = await subjectsOf({ relation: 'hasReview', objectSite: data.siteName, page: 5 });
    expect(past).toMatchObject({ items: [], total: 2 });
  });

  test('once the DOI is cached, a dry run of the same edges queues nothing', async () => {
    await links.fetchLinkMetadata([PREPRINT_KEY]);
    const prisma = await getPrismaClient();
    await expect(
      prisma.linkMetadata.findUnique({ where: { key: PREPRINT_KEY } }),
    ).resolves.toMatchObject({
      status: 'found',
      source: 'doi.org',
    });
    const before = (await linkJobsFor(PREPRINT_KEY)).length;

    await registerWorks(body(true));

    expect(await linkJobsFor(PREPRINT_KEY)).toHaveLength(before);
  });

  test('a DOI doi.org has no record of comes back with external null', async () => {
    const dto = await relationsOf(REVIEW_DOI);
    // The review is hosted, so the preprint is the only identifier, and it is known
    expect(dto.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ external: expect.objectContaining({ title: 'The preprint' }) }),
      ]),
    );
    const unknown = await relationsOf(`10.0000/unknown.${run}`);
    expect(unknown).toMatchObject({ external: null, items: [], total: 0 });
  });

  test('the database refuses an end that is both a work and an identifier, and a second copy of an edge', async () => {
    const prisma = await getPrismaClient();
    const now = new Date().toISOString();
    const review = await prisma.work.findFirstOrThrow({ where: { key: `test-review-${run}` } });
    const edge = {
      date_created: now,
      date_modified: now,
      type: 'isReviewOf',
      from_work_id: review.id,
      to_identifier_type: 'doi',
      to_identifier: PREPRINT,
      created_by_id: data.userId,
    };

    await expect(
      prisma.workRelation.create({
        data: { ...edge, id: uuidv7(), to_work_id: data.workId },
      }),
    ).rejects.toThrow();
    await expect(prisma.workRelation.create({ data: { ...edge, id: uuidv7() } })).rejects.toThrow(
      /Unique constraint/,
    );
  });
});
