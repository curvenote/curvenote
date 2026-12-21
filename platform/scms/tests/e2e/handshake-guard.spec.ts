/**
 * The handshake route guard, end to end against a running test server with Postgres.
 * Run with `bun run test:e2e:handshake` (needs `test:db:reset` and the test server on 3032).
 *
 * The test config (.app-config.test.yml) sets `api.handshakeRouteGuard: enforce`. A job handshake
 * is honoured only on the seven opted-in handlers and must match its job; every other route gets
 * a 401. Tokens are signed with the test issuer and secret (.app-config.test.yml handshakeIssuer,
 * .app-config.secrets.test.yml handshakeSigningSecret).
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { ActivityType, JobStatus, getLowLevelPrismaClient } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import { KnownJobTypes } from '@curvenote/scms-core';
import { createHandshakeToken, createScopedHandshakeToken } from '@curvenote/scms-server';
import {
  cleanupTestUser,
  createTestUser,
  deleteJob,
  loadTestConfig,
  seedJob,
  testSigning,
  users,
} from './helpers';

const BASE = 'http://localhost:3032';
const ISSUER = testSigning.handshakeIssuer;
const SECRET = testSigning.handshakeSecret;

const JOB_A = 'handshake-guard-job-a';
const JOB_B = 'handshake-guard-job-b';
/**
 * Any submission version id: the guard refuses the token before anything is looked up, so the
 * id need not exist (the test seed generates its ids).
 */
const SEEDED_VERSION = '1f099950-976f-4f85-96fe-55db50d69d6b';

const tokenA = createHandshakeToken(JOB_A, KnownJobTypes.CONVERTER_TASK, ISSUER, SECRET);
const tokenB = createHandshakeToken(JOB_B, KnownJobTypes.CONVERTER_TASK, ISSUER, SECRET);
const tokenAWithCheckAud = createHandshakeToken(JOB_A, KnownJobTypes.CHECK, ISSUER, SECRET);
const expiredTokenA = createHandshakeToken(
  JOB_A,
  KnownJobTypes.CONVERTER_TASK,
  ISSUER,
  SECRET,
  Math.floor(Date.now() / 1000) - 60,
);
const cronLoopback = createScopedHandshakeToken('POST:/v1/loopback', ISSUER, SECRET);

function call(method: string, path: string, token: string, body?: unknown, form = false) {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  let payload: string | undefined;
  if (body !== undefined) {
    if (form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(body as Record<string, string>).toString();
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }
  return fetch(`${BASE}${path}`, { method, headers, body: payload, redirect: 'manual' });
}

describe('handshake route guard (enforce)', () => {
  beforeAll(async () => {
    const prisma = await getLowLevelPrismaClient();
    await seedJob(JOB_A);
    await seedJob(JOB_B);
    // seedJob makes a QUEUED CHECK job; job A is a RUNNING converter job.
    await prisma.job.update({
      where: { id: JOB_A },
      data: { job_type: KnownJobTypes.CONVERTER_TASK, status: JobStatus.RUNNING },
    });
    await prisma.job.update({
      where: { id: JOB_B },
      data: { job_type: KnownJobTypes.CONVERTER_TASK, status: JobStatus.RUNNING },
    });
  });

  afterAll(async () => {
    await deleteJob(JOB_A);
    await deleteJob(JOB_B);
  });

  describe('job token A is refused on routes that have not opted in', () => {
    test.each([
      ['POST', '/app/settings/tokens', { formAction: 'create', name: 'from-a-job' }, true],
      ['GET', '/app/system/users', undefined, false],
      ['GET', '/v1/my/user', undefined, false],
      ['POST', '/v1/jobs', { job_type: KnownJobTypes.CHECK, payload: {} }, false],
      // Not even the one type a user may create over HTTP
      ['POST', '/v1/jobs', { job_type: KnownJobTypes.CLI_CHECK, payload: {} }, false],
      ['POST', '/v1/sites/science/submissions', { work_version_id: SEEDED_VERSION }, false],
      ['POST', '/v1/sites/science/sign', { path: 'x' }, false],
      ['PATCH', '/v1/sites/science', { title: 'x' }, false],
      ['GET', `/v1/previews/${SEEDED_VERSION}`, undefined, false],
    ] as const)('%s %s → 401', async (method, path, body, form) => {
      const res = await call(method, path, tokenA, body, form);
      expect(res.status).toBe(401);
    });
  });

  describe('job token A on its own opted-in routes', () => {
    test('PATCH /v1/jobs/A {status: RUNNING} → 200', async () => {
      const res = await call('PATCH', `/v1/jobs/${JOB_A}`, tokenA, { status: JobStatus.RUNNING });
      expect(res.status).toBe(200);
    });

    test('GET /v1/jobs/A → 200', async () => {
      const res = await call('GET', `/v1/jobs/${JOB_A}`, tokenA);
      expect(res.status).toBe(200);
    });

    test('POST /v1/uploads/stage {files: []} → 200', async () => {
      const res = await call('POST', '/v1/uploads/stage', tokenA, { files: [] });
      expect(res.status).toBe(200);
    });
  });

  describe('job binding on PATCH /v1/jobs/A', () => {
    test('job token B (other job) → 401', async () => {
      const res = await call('PATCH', `/v1/jobs/${JOB_A}`, tokenB, { status: JobStatus.RUNNING });
      expect(res.status).toBe(401);
    });

    test('token for A with aud CHECK → 401', async () => {
      const res = await call('PATCH', `/v1/jobs/${JOB_A}`, tokenAWithCheckAud, {
        status: JobStatus.RUNNING,
      });
      expect(res.status).toBe(401);
    });

    test('expired token for A → 401', async () => {
      const res = await call('PATCH', `/v1/jobs/${JOB_A}`, expiredTokenA, {
        status: JobStatus.RUNNING,
      });
      expect(res.status).toBe(401);
    });
  });

  describe('cron token', () => {
    test('cron token POST:/v1/loopback on GET /v1/my/user → 401', async () => {
      const res = await call('GET', '/v1/my/user', cronLoopback);
      expect(res.status).toBe(401);
    });

    test('cron token POST:/v1/loopback on POST /v1/loopback → 200', async () => {
      const res = await call('POST', '/v1/loopback', cronLoopback, {});
      expect(res.status).toBe(200);
    });
  });
});

/**
 * PUT /v1/sites/:site/submissions/:id/status attributes the change to the
 * job's `invoked_by_id`, never to a `userId` the worker sends in the body.
 */
describe('status callback takes the user from the job row', () => {
  const JOB_STATUS = 'handshake-guard-job-status';
  const prismaReady = getLowLevelPrismaClient();
  let ownerId: string;
  let otherId: string;
  let version: { id: string; submission_id: string };
  let fixtureIds: {
    work: string;
    workVersion: string;
    submission: string;
    submissionVersion: string;
  };
  let since: string;
  /**
   * CHECK (a core in-process type) is refused here, and so are states that make
   * the version public. The job is a PMC deposit, the one type that calls this route, and the
   * status a non-public state of the science site's SIMPLE workflow. The submission is this test's
   * own: mutating a seeded published version hides it from the public-read specs running in parallel.
   */
  const JOB_TYPE = 'PMC_DEPOSIT_FTP';
  const status = 'INCOMPLETE';
  let hasPlaceholderStorage: boolean;

  beforeAll(async () => {
    const prisma = await prismaReady;
    const { api } = (await loadTestConfig()).fullConfig as {
      api: { storage?: { provider?: string }; storageSASecretKeyfile?: string };
    };
    hasPlaceholderStorage = !api.storage?.provider && api.storageSASecretKeyfile?.trim() === '{}';
    ownerId = (await createTestUser()).id;
    otherId = (await createTestUser()).id;

    const science = await prisma.site.findUniqueOrThrow({
      where: { name: 'science' },
      select: { id: true },
    });
    const collection = await prisma.collection.findFirstOrThrow({
      where: { site_id: science.id, name: 'articles' },
      select: { id: true },
    });
    const kind = await prisma.submissionKind.findFirstOrThrow({
      where: { site_id: science.id, name: 'Original' },
      select: { id: true },
    });
    fixtureIds = {
      work: uuidv7(),
      workVersion: uuidv7(),
      submission: uuidv7(),
      submissionVersion: uuidv7(),
    };
    const stamp = {
      date_created: new Date().toISOString(),
      date_modified: new Date().toISOString(),
    };
    await prisma.work.create({
      data: { id: fixtureIds.work, ...stamp, created_by_id: users.support.id },
    });
    await prisma.workVersion.create({
      data: {
        id: fixtureIds.workVersion,
        ...stamp,
        title: 'E2E: an isolated status-callback submission',
        authors: [],
        cdn: 'https://prv.curvenote.example/',
        cdn_key: uuidv7(),
        work_id: fixtureIds.work,
      },
    });
    await prisma.submission.create({
      data: {
        id: fixtureIds.submission,
        ...stamp,
        submitted_by_id: users.support.id,
        site_id: science.id,
        kind_id: kind.id,
        collection_id: collection.id,
        work_id: fixtureIds.work,
      },
    });
    await prisma.submissionVersion.create({
      data: {
        id: fixtureIds.submissionVersion,
        ...stamp,
        status: 'DRAFT',
        work_version_id: fixtureIds.workVersion,
        submitted_by_id: users.support.id,
        submission_id: fixtureIds.submission,
      },
    });
    version = { id: fixtureIds.submissionVersion, submission_id: fixtureIds.submission };

    await seedJob(JOB_STATUS, {
      job_type: JOB_TYPE,
      status: JobStatus.RUNNING,
      invoked_by_id: ownerId,
    });
    await prisma.submissionVersion.update({
      where: { id: version.id },
      data: { job_id: JOB_STATUS },
    });
    since = new Date().toISOString();
  });

  afterAll(async () => {
    const prisma = await prismaReady;
    await prisma.activity.deleteMany({
      where: { submission_version_id: version.id, date_created: { gte: since } },
    });
    await prisma.submissionVersion.deleteMany({ where: { id: fixtureIds.submissionVersion } });
    await prisma.submission.deleteMany({ where: { id: fixtureIds.submission } });
    await prisma.workVersion.deleteMany({ where: { id: fixtureIds.workVersion } });
    await prisma.work.deleteMany({ where: { id: fixtureIds.work } });
    await deleteJob(JOB_STATUS);
    await cleanupTestUser(ownerId);
    await cleanupTestUser(otherId);
  });

  test("a body userId Y is ignored: the status change is by the job's invoker X", async () => {
    const prisma = await prismaReady;
    const token = createHandshakeToken(JOB_STATUS, JOB_TYPE, ISSUER, SECRET);
    const res = await call(
      'PUT',
      `/v1/sites/science/submissions/${version.submission_id}/status`,
      token,
      { status, userId: otherId },
    );
    /**
     * After the change is committed the route syncs the submission's public assets through the
     * storage provider (syncSubmissionAssets). The test config's storage is a placeholder (every
     * bucket's uri is `qwerty`, `storageSASecretKeyfile: '{}'`), so that sync, and only that step,
     * fails there and the route answers 500; the 200 is proven in the route test, which mocks it.
     * Every check before the commit (guard, job binding, job type, workflow state) answers 4xx,
     * and the rows below must show the committed change.
     */
    expect(res.status).toBe(hasPlaceholderStorage ? 500 : 200);
    const row = await prisma.submissionVersion.findUniqueOrThrow({
      where: { id: version.id },
      select: { status: true, job_id: true },
    });
    expect(row).toEqual({ status, job_id: JOB_STATUS });
    const activity = await prisma.activity.findFirstOrThrow({
      where: {
        submission_version_id: version.id,
        activity_type: ActivityType.SUBMISSION_VERSION_STATUS_CHANGE,
        date_created: { gte: since },
      },
      orderBy: { date_created: 'desc' },
    });
    expect(activity.activity_by_id).toBe(ownerId);
  });
});
