/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, beforeAll } from 'vitest';
import { uuidv7 } from 'uuidv7';
import { SiteRole } from '@curvenote/scms-db';
import {
  createSessionToken,
  etlRegisterWorksFromRequest,
  getConfig,
  getPrismaClient,
  withContext,
} from '@curvenote/scms-server';
import { normalizeWorkRelationIdentifier } from '@curvenote/common';
import { loadRelations } from '../../../app/routes/api/v1.relations/relations.server';
import { createTestData, type TestData } from '../helpers/mocks';

/**
 * `register-works` and `/v1/relations` against a real database: the works and edges written in one
 * transaction, the database's own constraints on edges, and the public read of them by DOI.
 */

const run = uuidv7().slice(-12);
// A bioRxiv DOI, the one prefix whose version (`v2`) is dropped on write and on read.
const PREPRINT = `10.1101/2026.01.01.${run}`;
const REVIEW_DOI = `10.0000/review.${run}`;

let data: TestData;
let token: string;
let kind: string;
let collection: string;

function body(dryRun = false) {
  const work = (ref: string, title: string, doi?: string) => ({
    ref,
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
    works: [work('review', 'Review #1', REVIEW_DOI), work('response', 'Author response')],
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

beforeAll(async () => {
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
  });

  test('the preprint DOI, with or without a version, lists the review and the response', async () => {
    for (const asked of [PREPRINT, `https://doi.org/${PREPRINT}v3`]) {
      const dto = await relationsOf(asked);
      expect(dto.doi).toBe(PREPRINT);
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
