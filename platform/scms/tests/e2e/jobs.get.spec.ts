/**
 * GET /v1/jobs/:jobId end to end against a running test server with Postgres.
 * Run with `bun run test:e2e:jobs` (needs `test:db:reset` and the test server on 3032).
 *
 * A job is read only by its owner, its own handshake, a system admin, or staff of the site it
 * belongs to (here: the site of the seeded submission version whose `job_id` is the job). Anyone
 * else gets 401 (anonymous, another job's handshake) or 403 (another user), and the response
 * carries no `Access-Control-Allow-Origin`.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { JobStatus, SiteRole, getLowLevelPrismaClient } from '@curvenote/scms-db';
import { KnownJobTypes } from '@curvenote/scms-core';
import { createHandshakeToken } from '@curvenote/scms-server';
import {
  apiFetch,
  cleanupTestUser,
  createTestUser,
  deleteJob,
  expectJob,
  expectStatus,
  findSubmissionVersion,
  generateTestToken,
  getToken,
  seedJob,
  testSigning,
  users,
} from './helpers';

const ISSUER = testSigning.handshakeIssuer;
const SECRET = testSigning.handshakeSecret;

const id = 'existent-get-id';
const otherJobId = 'existent-get-other-id';
/** A completed CHECK job whose results name a submission. */
const completedCheckJobId = 'existent-get-completed-check-id';

const ownHandshake = createHandshakeToken(id, KnownJobTypes.CHECK, ISSUER, SECRET);
const otherHandshake = createHandshakeToken(otherJobId, KnownJobTypes.CHECK, ISSUER, SECRET);

function get(jobId: string, headers: Record<string, string> = {}) {
  return apiFetch(`jobs/${jobId}`, { method: 'GET', headers });
}

const bearer = (token: string | undefined) => ({ Authorization: `Bearer ${token}` });

describe('jobs.get', () => {
  const tokens: Record<'owner' | 'other' | 'staff' | 'admin', string | undefined> = {
    owner: undefined,
    other: undefined,
    staff: undefined,
    admin: undefined,
  };
  const userIds: string[] = [];
  let previousVersionJobId: string | null = null;
  /** A seeded submission version on science (the test seed generates its id). */
  let seededVersion = '';

  beforeAll(async () => {
    const prisma = await getLowLevelPrismaClient();
    seededVersion = (await findSubmissionVersion('science')).id;
    const version = await prisma.submissionVersion.findUniqueOrThrow({
      where: { id: seededVersion },
      include: { submission: { include: { site: true } } },
    });

    const owner = await createTestUser();
    const other = await createTestUser();
    const staff = await createTestUser(undefined, {
      siteRoles: [{ siteName: version.submission.site.name, role: SiteRole.MEMBER }],
    });
    userIds.push(owner.id, other.id, staff.id);
    tokens.owner = await generateTestToken(owner as any);
    tokens.other = await generateTestToken(other as any);
    tokens.staff = await generateTestToken(staff as any);
    tokens.admin = await getToken(users.support);

    await seedJob(id, { job_type: KnownJobTypes.CHECK, invoked_by_id: owner.id });
    await seedJob(otherJobId, { job_type: KnownJobTypes.CHECK });
    await seedJob(completedCheckJobId, {
      job_type: KnownJobTypes.CHECK,
      status: JobStatus.COMPLETED,
      invoked_by_id: owner.id,
      payload: { journal: version.submission.site.name },
      results: { submissionId: version.submission_id },
    });

    // The job belongs to the staff member's site through the version's job_id (a CLI build link)
    previousVersionJobId = version.job_id;
    await prisma.submissionVersion.update({ where: { id: seededVersion }, data: { job_id: id } });
  });

  afterAll(async () => {
    const prisma = await getLowLevelPrismaClient();
    await prisma.submissionVersion.update({
      where: { id: seededVersion },
      data: { job_id: previousVersionJobId },
    });
    await deleteJob(id);
    await deleteJob(otherJobId);
    await deleteJob(completedCheckJobId);
    for (const userId of userIds) await cleanupTestUser(userId);
  });

  test('GET /jobs/id - anonymous - 401', async () => {
    await expectStatus(401, `jobs/${id}`);
  });

  test('GET /jobs/id - anonymous, non-existent id - 401, not 404', async () => {
    await expectStatus(401, 'jobs/non-existent-id');
  });

  test('GET /jobs/id - another user - 403', async () => {
    const resp = await get(id, bearer(tokens.other));
    expect(resp.status).toBe(403);
  });

  test('GET /jobs/id - owner - 200 with payload', async () => {
    const resp = await get(id, bearer(tokens.owner));
    expect(resp.status).toBe(200);
    const dto = await resp.json();
    expect(dto).toMatchObject({ id });
    expectJob(dto, { payload: { test: 'payload' } });
  });

  test('GET /jobs/id - system admin - 200', async () => {
    const resp = await get(id, bearer(tokens.admin));
    expect(resp.status).toBe(200);
    const dto = await resp.json();
    expect(dto).toMatchObject({ id });
    expectJob(dto, { payload: { test: 'payload' } });
  });

  test('GET /jobs/id - staff of the site whose submission version has this job_id - 200', async () => {
    const resp = await get(id, bearer(tokens.staff));
    expect(resp.status).toBe(200);
    expect(await resp.json()).toMatchObject({ id });
  });

  test('GET /jobs/id - its own handshake - 200', async () => {
    const resp = await get(id, bearer(ownHandshake));
    expect(resp.status).toBe(200);
    expect(await resp.json()).toMatchObject({ id, payload: { test: 'payload' } });
  });

  test('GET /jobs/id - a handshake for another job - 401', async () => {
    const resp = await get(id, bearer(otherHandshake));
    expect(resp.status).toBe(401);
  });

  test('GET /jobs/id - no access-control-allow-origin', async () => {
    const resp = await get(id, { ...bearer(tokens.owner), Origin: 'https://elsewhere.example' });
    expect(resp.status).toBe(200);
    expect(resp.headers.get('access-control-allow-origin')).toBeNull();
  });

  test('GET /jobs/id - system admin, non-existent id - 404', async () => {
    const resp = await get('non-existent-id', bearer(tokens.admin));
    expect(resp.status).toBe(404);
  });

  test('GET /jobs/id - owner of a completed CHECK job with results.submissionId - 200, no results.signature', async () => {
    const resp = await get(completedCheckJobId, bearer(tokens.owner));
    expect(resp.status).toBe(200);
    const dto = (await resp.json()) as { results: Record<string, unknown> };
    expect(dto.results).toMatchObject({ submissionId: expect.any(String) });
    expect(dto.results.signature).toBeUndefined();
  });
});
