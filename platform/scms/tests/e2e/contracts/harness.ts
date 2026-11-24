/**
 * The contract harness: a worker's real client against the real route handlers of a
 * running test server, with a real signed job token. Needs Postgres and the test server
 * (vitest.config.contracts.mjs starts it, as the e2e specs do); runs in `E2E · scms`.
 *
 * Jobs are seeded in the test database with tests/e2e/helpers.ts, as tests/e2e/machinePrincipals.ts
 * seeds the persona sweep's. The job a token is minted for is read back from the database, never
 * built from what a test passes in. Tokens are minted with the SCMS test config's machine token keys,
 * so the server verifies them as it would a token its own handlers minted.
 *
 * The client is `SCMSClient` from scms-tasks, imported by relative source path (platform/scms
 * cannot depend on the package without an install).
 */
import { randomUUID } from 'node:crypto';
import { ActivityType, JobStatus, SystemRole, getLowLevelPrismaClient } from '@curvenote/scms-db';
import type { ProfileJob, TokenProfile } from '@curvenote/scms-core';
import { converterProfileJob, loadMachineTokenKeys, mintJobToken } from '@curvenote/scms-server';
import { SCMSClient } from '../../../../../packages/scms-tasks/src/index.js';
import { cleanupTestUser, createTestUser, deleteJob, loadTestConfig, seedJob } from '../helpers';

export const BASE_URL = 'http://localhost:3032';
const SITE_NAME = 'science';

export type ContractFixture = {
  jobType: string;
  jobId: string;
  /** A second job of the same type and invoker, for the refusals. */
  otherJobId: string;
  invokedBy: string;
  workId?: string;
  workVersionId?: string;
  siteName: string;
  submissionId?: string;
  /** With `ownWork`: the own job's fresh work version's storage (a UUID key on the public CDN). */
  cdn?: string;
  cdnKey?: string;
  /** With `ownWork`: the other job's work and version, on another fresh work, and its key. */
  otherWorkId?: string;
  otherWorkVersionId?: string;
  otherCdnKey?: string;
};

const seeded: ContractFixture[] = [];
/** Works `seedOwnWork` made, deleted after their jobs. */
const seededWorks: { workId: string; workVersionId: string }[] = [];
/** Collections, submissions and versions `seedSubmission` made, deleted before their jobs. */
const seededSubmissions: { collectionId: string; submissionId: string; versionId: string }[] = [];

/**
 * A fresh collection on the seeded site with `workflow` (default SIMPLE), and in it a
 * submission of `invokedBy`'s work version whose one version (status `status`, default PENDING)
 * is the job's, as a transition that runs a job leaves it. The status route resolves the
 * submission's workflow from the collection.
 */
export async function seedSubmission(opts: {
  invokedBy: string;
  workId: string;
  workVersionId: string;
  jobId: string;
  workflow?: string;
  status?: string;
}): Promise<{ siteId: string; submissionId: string; versionId: string }> {
  const prisma = await getLowLevelPrismaClient();
  const kind = await prisma.submissionKind.findFirstOrThrow({
    where: { site: { name: SITE_NAME } },
    select: { id: true, site_id: true },
  });
  const date = new Date().toISOString();
  const collectionId = randomUUID();
  const submissionId = randomUUID();
  const versionId = randomUUID();
  await prisma.collection.create({
    data: {
      id: collectionId,
      name: `contract-${collectionId}`,
      slug: `contract-${collectionId}`,
      date_created: date,
      date_modified: date,
      workflow: opts.workflow ?? 'SIMPLE',
      content: {},
      site_id: kind.site_id,
    },
  });
  seededSubmissions.push({ collectionId, submissionId, versionId });
  await prisma.submission.create({
    data: {
      id: submissionId,
      date_created: date,
      date_modified: date,
      submitted_by_id: opts.invokedBy,
      kind_id: kind.id,
      site_id: kind.site_id,
      collection_id: collectionId,
      work_id: opts.workId,
    },
  });
  await prisma.submissionVersion.create({
    data: {
      id: versionId,
      date_created: date,
      date_modified: date,
      status: opts.status ?? 'PENDING',
      work_version_id: opts.workVersionId,
      submitted_by_id: opts.invokedBy,
      submission_id: submissionId,
      job_id: opts.jobId,
    },
  });
  return { siteId: kind.site_id, submissionId, versionId };
}

/** Points a seeded submission version at another job (a second run of the same deposit). */
export async function linkSubmissionVersion(versionId: string, jobId: string): Promise<void> {
  const prisma = await getLowLevelPrismaClient();
  await prisma.submissionVersion.update({ where: { id: versionId }, data: { job_id: jobId } });
}

/** A submission version's status and the user its latest status activity is by. */
export async function submissionVersionState(
  versionId: string,
): Promise<{ status: string; activityBy?: string | null }> {
  const prisma = await getLowLevelPrismaClient();
  const version = await prisma.submissionVersion.findUniqueOrThrow({
    where: { id: versionId },
    select: { status: true },
  });
  const activity = await prisma.activity.findFirst({
    where: {
      submission_version_id: versionId,
      activity_type: ActivityType.SUBMISSION_VERSION_STATUS_CHANGE,
    },
    orderBy: { date_created: 'desc' },
    select: { activity_by_id: true },
  });
  return { status: version.status, activityBy: activity?.activity_by_id };
}

/**
 * Whether the test config's storage is a placeholder (every bucket `qwerty`, no keyfile): a status
 * change is committed, then the route's asset sync fails there (500, as handshake-guard.spec.ts
 * explains); with real storage it is 200.
 */
export async function hasPlaceholderStorage(): Promise<boolean> {
  const { api } = (await loadTestConfig()).fullConfig as {
    api: { storage?: { provider?: string }; storageSASecretKeyfile?: string };
  };
  return !api.storage?.provider && api.storageSASecretKeyfile?.trim() === '{}';
}

/**
 * A fresh work owned by `invokedBy` with one version whose `cdn_key` is a new lower-case UUID on
 * the test config's public CDN, as a work the CLI pushed would have.
 */
export async function seedOwnWork(
  invokedBy: string,
): Promise<{ workId: string; workVersionId: string; cdn: string; cdnKey: string }> {
  const prisma = await getLowLevelPrismaClient();
  const config = (await loadTestConfig()).fullConfig as any;
  const pub: string = config.api.knownBucketInfoMap.pub.cdn;
  const cdn = pub.endsWith('/') ? pub : `${pub}/`;
  const date = new Date().toISOString();
  const workId = randomUUID();
  const workVersionId = randomUUID();
  const cdnKey = randomUUID();
  await prisma.work.create({
    data: { id: workId, date_created: date, date_modified: date, created_by_id: invokedBy },
  });
  seededWorks.push({ workId, workVersionId });
  await prisma.workUser.create({
    data: {
      id: randomUUID(),
      date_created: date,
      date_modified: date,
      role: 'OWNER',
      work_id: workId,
      user_id: invokedBy,
    },
  });
  await prisma.workVersion.create({
    data: {
      id: workVersionId,
      work_id: workId,
      date_created: date,
      date_modified: date,
      cdn,
      cdn_key: cdnKey,
      title: 'Contract work',
      authors: [],
      author_details: [],
      metadata: { version: 1, files: {} },
    },
  });
  return { workId, workVersionId, cdn, cdnKey };
}

async function linkJob(jobId: string, workVersionId: string) {
  const prisma = await getLowLevelPrismaClient();
  await prisma.linkedJob.create({
    data: {
      id: `${jobId}-link`,
      date_created: new Date().toISOString(),
      job_id: jobId,
      work_version_id: workVersionId,
    },
  });
}

/**
 * Seeds a job of `type` (and a second one) with `status`, invoked by a fresh user of
 * `invokedByRole`, optionally linked to a work version (LinkedJob) or a submission on the seeded
 * site `science`.
 */
export async function seedContractJob(opts: {
  type: string;
  status?: JobStatus;
  invokedByRole?: SystemRole;
  workVersion?: boolean;
  /** Link the own job to a fresh work version, and the other job to another fresh work's. */
  ownWork?: boolean;
  submission?: boolean;
}): Promise<ContractFixture> {
  const prisma = await getLowLevelPrismaClient();
  const invoker = await createTestUser(opts.invokedByRole ?? SystemRole.USER);
  const unique = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  const slug = opts.type.toLowerCase().replace(/_/g, '-');
  const fixture: ContractFixture = {
    jobType: opts.type,
    jobId: `contract-${slug}-${unique}`,
    otherJobId: `contract-${slug}-other-${unique}`,
    invokedBy: invoker.id,
    siteName: SITE_NAME,
  };
  seeded.push(fixture);
  const job = {
    job_type: opts.type,
    invoked_by_id: invoker.id,
    status: opts.status ?? JobStatus.QUEUED,
  };
  await seedJob(fixture.jobId, job);
  await seedJob(fixture.otherJobId, job);

  if (opts.workVersion) {
    const { work_version } = await prisma.submissionVersion.findFirstOrThrow({
      where: { submission: { site: { name: SITE_NAME } } },
      select: { work_version: { select: { id: true, work_id: true } } },
    });
    await prisma.linkedJob.create({
      data: {
        id: `${fixture.jobId}-link`,
        date_created: new Date().toISOString(),
        job_id: fixture.jobId,
        work_version_id: work_version.id,
      },
    });
    fixture.workId = work_version.work_id;
    fixture.workVersionId = work_version.id;
  }
  if (opts.ownWork) {
    const own = await seedOwnWork(invoker.id);
    const other = await seedOwnWork(invoker.id);
    await linkJob(fixture.jobId, own.workVersionId);
    await linkJob(fixture.otherJobId, other.workVersionId);
    fixture.workId = own.workId;
    fixture.workVersionId = own.workVersionId;
    fixture.cdn = own.cdn;
    fixture.cdnKey = own.cdnKey;
    fixture.otherWorkId = other.workId;
    fixture.otherWorkVersionId = other.workVersionId;
    fixture.otherCdnKey = other.cdnKey;
  }
  if (opts.submission) {
    const submission = await prisma.submission.findFirstOrThrow({
      where: { site: { name: SITE_NAME } },
      select: { id: true },
    });
    fixture.submissionId = submission.id;
  }
  return fixture;
}

/** Deletes every submission `seedSubmission`, and every job, work and user `seedContractJob` made. */
export async function cleanupContractJobs(): Promise<void> {
  const prisma = await getLowLevelPrismaClient();
  for (const { collectionId, submissionId, versionId } of seededSubmissions.splice(0)) {
    await prisma.activity.deleteMany({ where: { submission_version_id: versionId } });
    await prisma.activity.deleteMany({ where: { submission_id: submissionId } });
    await prisma.submissionVersion.deleteMany({ where: { id: versionId } });
    await prisma.submission.deleteMany({ where: { id: submissionId } });
    await prisma.collection.deleteMany({ where: { id: collectionId } });
  }
  const fixtures = seeded.splice(0);
  for (const fixture of fixtures) {
    for (const id of [fixture.jobId, fixture.otherJobId]) {
      await deleteJob(id).catch((error: unknown) =>
        console.error(`Could not delete contract job ${id}`, error),
      );
    }
  }
  for (const { workId, workVersionId } of seededWorks.splice(0)) {
    await prisma.linkedJob.deleteMany({ where: { work_version_id: workVersionId } });
    await prisma.workVersion.deleteMany({ where: { id: workVersionId } });
    await prisma.workUser.deleteMany({ where: { work_id: workId } });
    await prisma.work.deleteMany({ where: { id: workId } });
  }
  for (const fixture of fixtures) await cleanupTestUser(fixture.invokedBy);
}

/**
 * The CONVERTER_TASK profile job as the handler builds it: `converterProfileJob` over the job row
 * and its linked work version row, read from the database.
 */
export async function converterJobFor(
  jobId: string,
): Promise<ProfileJob & { tokenVersion: number }> {
  const prisma = await getLowLevelPrismaClient();
  const row = await prisma.job.findUniqueOrThrow({
    where: { id: jobId },
    select: { id: true, invoked_by_id: true, token_version: true },
  });
  const link = await prisma.linkedJob.findFirstOrThrow({
    where: { job_id: jobId },
    select: {
      work_version: { select: { id: true, work_id: true, cdn: true, cdn_key: true } },
    },
  });
  return { ...converterProfileJob(row, link.work_version), tokenVersion: row.token_version };
}

/** The job as the database holds it: id, type, invoker, token version and linked work version. */
export async function profileJobFor(
  fixture: ContractFixture,
  jobId: string = fixture.jobId,
): Promise<ProfileJob & { tokenVersion: number }> {
  const prisma = await getLowLevelPrismaClient();
  const row = await prisma.job.findUniqueOrThrow({
    where: { id: jobId },
    select: { id: true, job_type: true, invoked_by_id: true, token_version: true },
  });
  const link = await prisma.linkedJob.findFirst({
    where: { job_id: jobId },
    select: { work_version: { select: { id: true, work_id: true } } },
  });
  if (!row.invoked_by_id) throw new Error(`Contract job ${jobId} has no invoker`);
  return {
    id: row.id,
    type: row.job_type,
    invokedBy: row.invoked_by_id,
    tokenVersion: row.token_version,
    workId: link?.work_version.work_id,
    workVersionId: link?.work_version.id,
    submissionId: fixture.submissionId,
  };
}

/** A job token for the fixture's job (or `jobId`), minted with the test config's keys and `profile`. */
export async function mintFor(
  fixture: ContractFixture,
  profile: TokenProfile,
  profileJob?: ProfileJob & { tokenVersion: number },
  opts: { now?: number } = {},
): Promise<string> {
  const config = (await loadTestConfig()).fullConfig as unknown as AppConfig;
  const keys = await loadMachineTokenKeys(config);
  if (!keys) throw new Error('The test config has no api.machineTokens to mint with');
  const job = profileJob ?? (await profileJobFor(fixture));
  const { token } = await mintJobToken(job, profile, keys, { now: opts.now });
  return token;
}

/** The unverified claims of a token (the test reads what it minted or was given). */
export function claimsOf(token: string): Record<string, any> {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}

/** The part of an Express `Response` the scms-tasks handlers use, recording what they send. */
export type FakeExpressResponse = {
  headersSent: boolean;
  statusCode?: number;
  body?: Record<string, any>;
  status(code: number): FakeExpressResponse;
  send(body?: Record<string, any>): FakeExpressResponse;
};

export function fakeExpressResponse(): FakeExpressResponse {
  const res: FakeExpressResponse = {
    headersSent: false,
    status(code) {
      res.statusCode = code;
      return res;
    },
    send(body) {
      res.body = body;
      res.headersSent = true;
      return res;
    },
  };
  return res;
}

/** The URL a worker is given for its job. */
export function jobUrl(jobId: string): string {
  return `${BASE_URL}/v1/jobs/${jobId}`;
}

/** The worker's real client for the fixture's job (or `jobId`), holding `token`. */
export function scmsClient(token: string, fixture: ContractFixture, jobId = fixture.jobId) {
  const statusUrl = fixture.submissionId
    ? `${BASE_URL}/v1/sites/${fixture.siteName}/submissions/${fixture.submissionId}/status`
    : `${BASE_URL}/v1/sites/${fixture.siteName}/submissions/none/status`;
  return new SCMSClient(jobUrl(jobId), statusUrl, token);
}

/** The job's status in the database. */
export async function jobStatus(jobId: string): Promise<JobStatus> {
  const prisma = await getLowLevelPrismaClient();
  const row = await prisma.job.findUniqueOrThrow({
    where: { id: jobId },
    select: { status: true },
  });
  return row.status;
}
