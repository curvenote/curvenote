/**
 * POST /v1/jobs end to end against a running test server with Postgres. Run with
 * `bun run test:e2e:jobs` (needs `test:db:reset` and the test server on 3032).
 *
 * Over HTTP only a CLI_CHECK job may be created, by a signed-in active
 * user, and it is owned by that user. Every other type is created in-process and is refused here
 * (403). A job token never creates a job (401 under the test config's `enforce`); neither does a
 * cron token, an anonymous caller, or a disabled or pending user (401). A job id that already
 * exists is a 409 that changes and dispatches nothing.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { JobStatus, SystemRole, getLowLevelPrismaClient } from '@curvenote/scms-db';
import { KnownJobTypes } from '@curvenote/scms-core';
import { createHandshakeToken, createScopedHandshakeToken } from '@curvenote/scms-server';
import {
  apiFetch,
  cleanupTestUser,
  createTestUser,
  deleteJob,
  expectStatus,
  generateTestToken,
  getToken,
  seedJob,
  testSigning,
  users,
} from './helpers';

const ISSUER = testSigning.handshakeIssuer;
const SECRET = testSigning.handshakeSecret;

// The body's id must be a UUID (400 otherwise), so the reused id is one
const EXISTING_JOB = '018b9034-d660-7a20-9135-5794c1eb0c09';
const WORKER_JOB = 'jobs-post-worker-job';

const tokens: Record<string, string | undefined> = {};
const userIds: string[] = [];
let userId = '';
const createdJobIds: string[] = [];

function post(body: unknown, token?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return apiFetch('jobs', {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function jobsInvokedBy(id: string) {
  const prisma = await getLowLevelPrismaClient();
  return prisma.job.count({ where: { invoked_by_id: id } });
}

describe('jobs.post', () => {
  beforeAll(async () => {
    const user = await createTestUser();
    const disabled = await createTestUser(SystemRole.USER, { disabled: true });
    const pending = await createTestUser(SystemRole.USER, { pending: true });
    userId = user.id;
    userIds.push(user.id, disabled.id, pending.id);
    tokens.user = await generateTestToken(user as any);
    tokens.disabled = await generateTestToken(disabled as any);
    tokens.pending = await generateTestToken(pending as any);
    tokens.admin = await getToken(users.support);
    await seedJob(EXISTING_JOB, {
      job_type: KnownJobTypes.PUBLISH,
      status: JobStatus.CANCELLED,
      invoked_by_id: null,
    });
    await seedJob(WORKER_JOB, {
      job_type: KnownJobTypes.CONVERTER_TASK,
      status: JobStatus.RUNNING,
    });
  });

  afterAll(async () => {
    for (const id of createdJobIds) await deleteJob(id).catch(() => undefined);
    await deleteJob(EXISTING_JOB);
    await deleteJob(WORKER_JOB);
    for (const id of userIds) await cleanupTestUser(id);
  });

  describe('bad requests (signed-in user)', () => {
    test('POST /jobs - bad request - non-string job_type', async () => {
      const resp = await post({ job_type: { not: 'string' }, payload: {} }, tokens.user);
      expect(resp.status).toEqual(400);
      expect(resp.statusText).toMatch(/^job_type must be /);
    });
    test('POST /jobs - bad request - missing payload', async () => {
      const resp = await post({ job_type: KnownJobTypes.CLI_CHECK }, tokens.user);
      expect(resp.status).toEqual(400);
      expect(resp.statusText).toContain('a payload object is required');
    });
    test('POST /jobs - bad request - no body', async () => {
      const resp = await post(undefined, tokens.user);
      expect(resp.status).toEqual(400);
      expect(resp.statusText).toEqual('invalid request body');
    });
    test('POST /jobs - bad request - empty body', async () => {
      const resp = await post({}, tokens.user);
      expect(resp.status).toEqual(400);
      expect(resp.statusText).toContain('a payload object is required');
    });
    test.each(['invoked_by_id', 'scheduled_at', 'status', 'dependents'])(
      'POST /jobs - %s cannot be set by the caller (400)',
      async (field) => {
        const resp = await post(
          { job_type: KnownJobTypes.CLI_CHECK, payload: {}, [field]: 'x' },
          tokens.user,
        );
        expect(resp.status).toEqual(400);
      },
    );
  });

  describe('legitimate caller', () => {
    test('CLI: a CLI_CHECK job with payload and results is 201, QUEUED and owned by the caller', async () => {
      const payload = { site: 'science', key: 'jobs-post-key', source: {} };
      const results = { checks: { venue: 'science' } };
      const resp = await post({ job_type: KnownJobTypes.CLI_CHECK, payload, results }, tokens.user);
      expect(resp.status).toEqual(201);
      const json = (await resp.json()) as any;
      createdJobIds.push(json.id);
      expect(json).toMatchObject({ job_type: KnownJobTypes.CLI_CHECK, status: JobStatus.QUEUED });
      const prisma = await getLowLevelPrismaClient();
      const row = await prisma.job.findUnique({ where: { id: json.id } });
      expect(row).toMatchObject({
        job_type: KnownJobTypes.CLI_CHECK,
        status: JobStatus.QUEUED,
        invoked_by_id: userId,
        payload,
        results,
      });
    });
  });

  describe('every other type is refused over HTTP', () => {
    test.each([
      KnownJobTypes.CHECK,
      KnownJobTypes.PUBLISH,
      KnownJobTypes.UNPUBLISH,
      KnownJobTypes.CONVERTER_TASK,
    ])('POST /jobs - %s is 403 and creates nothing', async (jobType) => {
      const before = await jobsInvokedBy(userId);
      await expectStatus(403, 'jobs', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens.user}` },
        body: JSON.stringify({ job_type: jobType, payload: {} }),
      });
      expect(await jobsInvokedBy(userId)).toEqual(before);
    });
    test('POST /jobs - an omitted job_type (CHECK) is 403', async () => {
      const resp = await post({ payload: {} }, tokens.user);
      expect(resp.status).toEqual(403);
    });
    test('POST /jobs - an omitted job_type (CHECK) is 403 for a system admin too', async () => {
      const resp = await post(
        { payload: { status: 'some status code', url: 'https://example.com' } },
        tokens.admin,
      );
      expect(resp.status).toEqual(403);
    });
  });

  describe('a job id that already exists', () => {
    test('POST /jobs - reusing an existing id is 409 and the job is untouched', async () => {
      const prisma = await getLowLevelPrismaClient();
      const before = await prisma.job.findUnique({ where: { id: EXISTING_JOB } });
      const resp = await post(
        {
          id: EXISTING_JOB,
          job_type: KnownJobTypes.CLI_CHECK,
          payload: { marker: 'caller-payload' },
          results: { marker: 'caller-results' },
        },
        tokens.user,
      );
      expect(resp.status).toEqual(409);
      expect(await resp.text()).not.toContain('caller-results');
      const after = await prisma.job.findUnique({ where: { id: EXISTING_JOB } });
      expect(after).toEqual(before);
    });
  });

  describe('not allowed to create jobs', () => {
    test('POST /jobs - anonymous is 401', async () => {
      const resp = await post({ job_type: KnownJobTypes.CLI_CHECK, payload: {} });
      expect(resp.status).toEqual(401);
    });
    test.each(['disabled', 'pending'])('POST /jobs - a %s user is 401', async (who) => {
      const resp = await post({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, tokens[who]);
      expect(resp.status).toEqual(401);
    });
    test('POST /jobs - a job token is 401 (enforce)', async () => {
      const token = createHandshakeToken(WORKER_JOB, KnownJobTypes.CONVERTER_TASK, ISSUER, SECRET);
      const resp = await post({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, token);
      expect(resp.status).toEqual(401);
    });
    test('POST /jobs - a cron token is 401', async () => {
      const token = createScopedHandshakeToken('POST:/v1/jobs', ISSUER, SECRET);
      const resp = await post({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, token);
      expect(resp.status).toEqual(401);
    });
  });
});
