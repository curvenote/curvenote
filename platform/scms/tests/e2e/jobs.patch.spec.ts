/**
 * PATCH /v1/jobs/:jobId end to end against a running test server with Postgres. Run with
 * `bun run test:e2e:jobs` (needs `test:db:reset` and the test server on 3032).
 *
 * A user updates a job only as a system admin or as the owner of a
 * CLI-tracked job; a job's own handshake updates it only while it is QUEUED or RUNNING; CANCELLED
 * is final like COMPLETED and FAILED.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import {
  apiFetch,
  cleanupTestUser,
  createTestUser,
  deleteJob,
  expectJob,
  expectStatus,
  expectSuccess,
  generateTestToken,
  getToken,
  seedJob,
  testSigning,
  users,
} from './helpers';
import { JobStatus, getLowLevelPrismaClient } from '@curvenote/scms-db';
import { KnownJobTypes } from '@curvenote/scms-core';
import { createHandshakeToken } from '@curvenote/scms-server';

const { handshakeIssuer, handshakeSecret } = testSigning;
const id = 'existent-patch-id';
const handshake = createHandshakeToken(id, KnownJobTypes.CHECK, handshakeIssuer, handshakeSecret);
const handshake_bad_job_id = createHandshakeToken(
  'some-other-id',
  KnownJobTypes.CHECK,
  handshakeIssuer,
  handshakeSecret,
);
// The token is checked against the URL's job id before the job is loaded, so the 404 case signs
// its token for the id it asks for
const handshake_missing_job = createHandshakeToken(
  'non-existent-id',
  KnownJobTypes.CHECK,
  handshakeIssuer,
  handshakeSecret,
);
const expired_handshake = createHandshakeToken(
  'some-other-id',
  KnownJobTypes.CHECK,
  handshakeIssuer,
  handshakeSecret,
  Math.floor(Date.now() / 1000) - 60,
);

describe('jobs.patch', () => {
  beforeEach(async () => {
    await seedJob(id);
  });
  afterEach(async () => {
    await deleteJob(id);
  });
  describe('not authorized', () => {
    test('PATCH /jobs/id - not authorized - no token', async () => {
      await expectStatus(401, `jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: JobStatus.COMPLETED }),
        headers: {
          'content-type': 'application/json',
        },
      });
    });
    test('PATCH /jobs/id - not authorized - bad token', async () => {
      await expectStatus(401, `jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: JobStatus.COMPLETED }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer qwerty`,
        },
      });
    });
    test('PATCH /jobs/id - not authorized - expired', async () => {
      await expectStatus(401, `jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: JobStatus.COMPLETED }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${expired_handshake}`,
        },
      });
    });
    test('PATCH /jobs/id - not authorized - bad job id', async () => {
      await expectStatus(401, `jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: JobStatus.COMPLETED }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake_bad_job_id}`,
        },
      });
    });
  });
  describe('with authorization', () => {
    test('PATCH /jobs/id - non-existent id', async () => {
      await expectStatus(404, 'jobs/non-existent-id', {
        method: 'PATCH',
        body: JSON.stringify({ status: JobStatus.COMPLETED, results: { some: 'thing' } }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake_missing_job}`,
        },
      });
    });
    test('PATCH /jobs/id - bad request - non-string status', async () => {
      const resp = await expectStatus(400, `jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: { not: 'string' } }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake}`,
        },
      });
      expect(resp.statusText).toMatch(/^status must be .*QUEUED, RUNNING/);
    });
    test('PATCH /jobs/id - bad request - non-string message', async () => {
      const resp = await expectStatus(400, `jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: JobStatus.COMPLETED,
          handshake,
          message: { not: 'string' },
        }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake}`,
        },
      });
      expect(resp.statusText).toMatch(/^message must be a string/);
    });

    test('PATCH /jobs/id - bad request - no body', async () => {
      const resp = await expectStatus(400, `jobs/${id}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake}`,
        },
      });
      expect(resp.statusText).toEqual('invalid request body');
    });
    test('PATCH /jobs/id - fail job and prevent modification', async () => {
      const resp = await expectSuccess(`jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: JobStatus.FAILED }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake}`,
        },
      });
      const respJson = (await resp.json()) as any;
      expectJob(respJson, { status: JobStatus.FAILED, payload: { test: 'payload' } });
      const failResp = await expectStatus(400, `jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: JobStatus.RUNNING }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake}`,
        },
      });
      expect(failResp.statusText).toEqual('Cannot update FAILED job');
    });
    test('PATCH /jobs/id - complete job and prevent modification', async () => {
      const resp = await expectSuccess(`jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: JobStatus.COMPLETED,
          results: { test: 'result' },
        }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake}`,
        },
      });
      const respJson = (await resp.json()) as any;
      expectJob(respJson, {
        status: JobStatus.COMPLETED,
        payload: { test: 'payload' },
        results: { test: 'result' },
      });
      const failResp = await expectStatus(400, `jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: JobStatus.RUNNING }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake}`,
        },
      });
      expect(failResp.statusText).toEqual('Cannot update COMPLETED job');
    });
    test('PATCH /jobs/id - running updates append messages and keep results', async () => {
      const respStart = await expectSuccess(`jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: JobStatus.RUNNING,
          message: 'start',
        }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake}`,
        },
      });
      const respStartJson = await respStart.json();
      expectJob(respStartJson, {
        status: JobStatus.RUNNING,
        payload: { test: 'payload' },
        messages: ['start'],
      });
      const respCont = await expectSuccess(`jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: JobStatus.RUNNING,
          message: 'continue',
          results: { test: 'temp results' },
        }),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${handshake}`,
        },
      });
      const respContJson = await respCont.json();
      expectJob(respContJson, {
        status: JobStatus.RUNNING,
        payload: { test: 'payload' },
        messages: ['start', 'continue'],
        results: { test: 'temp results' },
      });
    });
  });
});

describe('jobs.patch: who may update a job', () => {
  const ISSUER = handshakeIssuer;
  const SECRET = handshakeSecret;
  const cliJob = 'patch-cli-check-id';
  const converterJob = 'patch-converter-id';
  const checkJob = 'patch-check-id';
  const otherJob = 'patch-other-id';
  const tokens: Record<'owner' | 'other' | 'admin', string | undefined> = {
    owner: undefined,
    other: undefined,
    admin: undefined,
  };
  const userIds: string[] = [];
  let ownerId = '';

  function patch(jobId: string, token: string | undefined, body: Record<string, unknown>) {
    return apiFetch(`jobs/${jobId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    });
  }

  const checkHandshake = createHandshakeToken(checkJob, KnownJobTypes.CHECK, ISSUER, SECRET);
  const otherHandshake = createHandshakeToken(otherJob, KnownJobTypes.CHECK, ISSUER, SECRET);

  beforeAll(async () => {
    const owner = await createTestUser();
    const other = await createTestUser();
    ownerId = owner.id;
    userIds.push(owner.id, other.id);
    tokens.owner = await generateTestToken(owner as any);
    tokens.other = await generateTestToken(other as any);
    tokens.admin = await getToken(users.support);
  });

  afterAll(async () => {
    for (const userId of userIds) await cleanupTestUser(userId);
  });

  beforeEach(async () => {
    await seedJob(cliJob, {
      job_type: KnownJobTypes.CLI_CHECK,
      status: JobStatus.QUEUED,
      invoked_by_id: ownerId,
    });
    await seedJob(converterJob, {
      job_type: KnownJobTypes.CONVERTER_TASK,
      status: JobStatus.RUNNING,
      invoked_by_id: ownerId,
    });
    await seedJob(checkJob, { job_type: KnownJobTypes.CHECK, status: JobStatus.RUNNING });
    await seedJob(otherJob, { job_type: KnownJobTypes.CHECK, status: JobStatus.RUNNING });
  });

  afterEach(async () => {
    for (const jobId of [cliJob, converterJob, checkJob, otherJob]) await deleteJob(jobId);
  });

  test('CLI flow: the owner PATCHes its CLI_CHECK job RUNNING, RUNNING, COMPLETED - 200 each', async () => {
    for (const [status, message] of [
      [JobStatus.RUNNING, 'Uploading work files to cdn'],
      [JobStatus.RUNNING, 'Checking submission'],
      [JobStatus.COMPLETED, 'Submission completed'],
    ]) {
      const resp = await patch(cliJob, tokens.owner, { status, message, results: {} });
      expect(resp.status, `${status} ${message}`).toBe(200);
      expect(await resp.json()).toMatchObject({ id: cliJob, status });
    }
  });

  test('CLI failure path: the owner PATCHes its CLI_CHECK job FAILED - 200', async () => {
    const resp = await patch(cliJob, tokens.owner, {
      status: JobStatus.FAILED,
      message: 'Submission from CLI failed',
      results: {},
    });
    expect(resp.status).toBe(200);
  });

  test('another user PATCHes the CLI_CHECK job - 403', async () => {
    const resp = await patch(cliJob, tokens.other, { status: JobStatus.COMPLETED });
    expect(resp.status).toBe(403);
  });

  test('the owner PATCHes its CONVERTER_TASK job - 403', async () => {
    const resp = await patch(converterJob, tokens.owner, { status: JobStatus.COMPLETED });
    expect(resp.status).toBe(403);
  });

  test('a system admin PATCHes a job - 200', async () => {
    const resp = await patch(converterJob, tokens.admin, { status: JobStatus.FAILED });
    expect(resp.status).toBe(200);
  });

  test('its own handshake PATCHes a RUNNING job - 200', async () => {
    const resp = await patch(checkJob, checkHandshake, { status: JobStatus.RUNNING });
    expect(resp.status).toBe(200);
  });

  test('a handshake for another job - 401', async () => {
    const resp = await patch(checkJob, otherHandshake, { status: JobStatus.COMPLETED });
    expect(resp.status).toBe(401);
  });

  test('CANCELLED is final - 400', async () => {
    const prisma = await getLowLevelPrismaClient();
    await prisma.job.update({ where: { id: checkJob }, data: { status: JobStatus.CANCELLED } });
    const resp = await patch(checkJob, tokens.admin, { status: JobStatus.RUNNING });
    expect(resp.status).toBe(400);
    expect(resp.statusText).toEqual('Cannot update CANCELLED job');
  });

  test.each([JobStatus.SCHEDULED, JobStatus.BLOCKED, JobStatus.CANCELLED])(
    'its own handshake cannot update a %s job (refused, status unchanged)',
    async (status) => {
      const prisma = await getLowLevelPrismaClient();
      await prisma.job.update({ where: { id: checkJob }, data: { status } });
      const resp = await patch(checkJob, checkHandshake, { status: JobStatus.COMPLETED });
      expect(resp.status).toBeGreaterThanOrEqual(400);
      expect(resp.status).toBeLessThan(500);
      const row = await prisma.job.findUniqueOrThrow({ where: { id: checkJob } });
      expect(row.status).toBe(status);
    },
  );
});
