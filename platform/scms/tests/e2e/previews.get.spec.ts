/**
 * GET /v1/previews/:submissionVersionId end to end. Run with `bun run test:e2e:previews` (needs
 * `test:db:reset` and the test server on 3032).
 *
 * A submission preview token opens only a version of the submission it was minted
 * for, anonymous or signed in; a signed-in user without site:submissions:read on the site gets
 * nothing more for carrying another submission's token, and a work-version token does not open a
 * submission preview.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, beforeAll, afterAll, expect } from 'vitest';
import { getLowLevelPrismaClient } from '@curvenote/scms-db';
import {
  apiFetch,
  cleanupTestUser,
  createTestUser,
  expectStatus,
  expectSubmissionVersion,
  expectSuccess,
  findSubmissionVersion,
  generateTestToken,
  getToken,
  testSigning,
  users,
} from './helpers';
import { createPreviewToken, createWorkVersionPreviewToken } from '@curvenote/scms-server';

describe('previews.get', () => {
  let token: string | undefined;
  let previewSignature: string | undefined;
  let versionId = '';

  beforeAll(async () => {
    token = await getToken(users.support);
    // The test seed generates submission ids, so look one up.
    const version = await findSubmissionVersion('science');
    versionId = version.id;
    previewSignature = createPreviewToken(
      version.submission_id,
      testSigning.previewIssuer,
      testSigning.previewSecret,
    );
  });
  test.each(['previews/submissionVersionId'])(
    'GET /v1/%s - bad auth header - 401',
    async (endpoint: string) => {
      await expectStatus(401, endpoint, {
        method: 'GET',
        headers: {
          Authorization: `Bearer qwerty123456`,
        },
      });
    },
  );
  test.each(['previews/submissionVersionId'])(
    'GET /v1/%s - bad signature - 401',
    async (endpoint: string) => {
      await expectStatus(401, `${endpoint}?preview=qwerty`, {
        method: 'GET',
      });
    },
  );
  test.each(['previews/submissionVersionId'])(
    'GET /v1/%s - no signature - 401',
    async (endpoint: string) => {
      await expectStatus(401, endpoint, {
        method: 'GET',
      });
    },
  );

  test('GET /previews/:submissionVersionId - good signature - 200', async () => {
    expect(previewSignature).toBeTypeOf('string');
    await expectSuccess(`previews/${versionId}?preview=${previewSignature}`, {
      method: 'GET',
    });
  });
  test('GET /previews/:submissionVersionId - good auth header - 200', async () => {
    const resp = await expectStatus(200, `previews/${versionId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    const submissionVersion = (await resp.json()) as any;
    expectSubmissionVersion(submissionVersion);
  });
});

describe('previews.get: a preview token opens only its own submission', () => {
  let submissionA = '';
  let versionOfA = '';
  let tokenForA: string;
  let versionOfB: string;
  let workVersionOfA: string;
  let readerToken: string | undefined;
  let readerId: string | undefined;

  const getPreview = (versionId: string, token: string, headers: Record<string, string> = {}) =>
    apiFetch(`previews/${versionId}?preview=${encodeURIComponent(token)}`, {
      method: 'GET',
      headers,
    });

  beforeAll(async () => {
    const prisma = await getLowLevelPrismaClient();
    // The test seed generates submission ids, so look them up: A is a seeded version on science
    const { id } = await findSubmissionVersion('science');
    const a = await prisma.submissionVersion.findUniqueOrThrow({ where: { id } });
    versionOfA = a.id;
    submissionA = a.submission_id;
    workVersionOfA = a.work_version_id;
    // Any seeded version of a different submission
    const b = await prisma.submissionVersion.findFirstOrThrow({
      where: { submission_id: { not: submissionA } },
    });
    versionOfB = b.id;
    tokenForA = createPreviewToken(
      submissionA,
      testSigning.previewIssuer,
      testSigning.previewSecret,
    );
    const reader = await createTestUser();
    readerId = reader.id;
    readerToken = await generateTestToken(reader as any);
  });

  afterAll(async () => {
    if (readerId) await cleanupTestUser(readerId);
  });

  test('anonymous, A’s token on A’s version - 200 (magic links and the theme apps)', async () => {
    const resp = await getPreview(versionOfA, tokenForA);
    expect(resp.status).toBe(200);
    expect(await resp.json()).toMatchObject({ id: versionOfA, submission_id: submissionA });
  });

  test('anonymous, A’s token on a version of submission B - 401', async () => {
    const resp = await getPreview(versionOfB, tokenForA);
    expect(resp.status).toBe(401);
  });

  test('signed in without site:submissions:read, A’s token on a version of submission B - 401', async () => {
    const resp = await getPreview(versionOfB, tokenForA, {
      Authorization: `Bearer ${readerToken}`,
    });
    expect(resp.status).toBe(401);
  });

  test('signed in without site:submissions:read, A’s token on A’s version - 200', async () => {
    const resp = await getPreview(versionOfA, tokenForA, {
      Authorization: `Bearer ${readerToken}`,
    });
    expect(resp.status).toBe(200);
  });

  test('anonymous, a work-version token for A’s work version on A’s submission version - 401', async () => {
    const workToken = createWorkVersionPreviewToken(
      workVersionOfA,
      testSigning.previewIssuer,
      testSigning.previewSecret,
    );
    const resp = await getPreview(versionOfA, workToken);
    expect(resp.status).toBe(401);
  });
});
