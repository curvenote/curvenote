/**
 * Machine principals for the persona sweep: the jobs the machine placeholders name,
 * seeded in the test database, and their tokens, minted with the SCMS test config's issuers and
 * keys (`testSigning` and `api.machineTokens`), so they are exactly what the test server would
 * accept or refuse. Needs Postgres: runs in `E2E · scms` only. What the placeholders mean, and the
 * minting, are unit tested offline in tests/matrix.
 */
import { randomUUID } from 'node:crypto';
import { JobStatus, SystemRole, getLowLevelPrismaClient } from '@curvenote/scms-db';
import {
  getTokenProfiles,
  loadMachineTokenKeys,
  registerExtensionJobs,
} from '@curvenote/scms-server';
import { extensions } from '../../app/extensions/server';
import {
  fixtureJobTypes,
  fixtureTokenDetails,
  mintPlaceholderValues,
  placeholderValuesForRow,
  type MachineFixture,
  type MachineSigning,
} from '../matrix/machineTokens';
import type { MachinePlaceholder } from '../matrix/placeholders';
import type { MachineFixtureOptions } from '../matrix/suites';
import {
  cleanupTestUser,
  createTestUser,
  deleteJob,
  loadTestConfig,
  seedJob,
  testSigning,
} from './helpers';

export type { MachineFixture };

/** The seeded site the linked work versions and submissions are on. */
const SITE_NAME = 'science';

/** Submission versions whose job link a fixture replaced, with the link to put back. */
const replacedSubmissionLinks = new Map<string, { versionId: string; jobId: string | null }>();

/** Works a fixture made, by its own job id, deleted after the jobs. */
const seededWorks = new Map<string, { workId: string; workVersionId: string }[]>();

/**
 * A fresh work owned by `invokedBy`, with one version whose `cdn_key` is a new lower-case UUID on
 * the test config's public CDN (commit takes only a UUID key, and the seeded site's
 * versions have legacy keys).
 */
async function seedWork(invokedBy: string) {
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
      title: 'Machine fixture work',
      authors: [],
      author_details: [],
      metadata: { version: 1, files: {} },
    },
  });
  return { workId, workVersionId, cdn, cdnKey };
}

/**
 * A check run on a work version, created by `createdBy`: what a profile that
 * reads `runId` names. Deleted with its work version (cascade).
 */
async function seedRun(workVersionId: string, createdBy: string): Promise<string> {
  const prisma = await getLowLevelPrismaClient();
  const date = new Date().toISOString();
  const id = randomUUID();
  await prisma.checkServiceRun.create({
    data: {
      id,
      date_created: date,
      date_modified: date,
      kind: 'machine-fixture',
      work_version_id: workVersionId,
      created_by_id: createdBy,
    },
  });
  return id;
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
 * Seeds, per job type the placeholders name: a RUNNING job (own), a second RUNNING job (other), a
 * COMPLETED job (finished) and a RUNNING job whose token_version is bumped to 2 (revoked: the
 * version 1 tokens minted for it no longer verify), invoked by a fresh USER. When a placeholder names its work, work
 * version, CDN or CDN_KEY, the own job is linked (LinkedJob) to a fresh work version the invoker
 * owns, and the other job to a second fresh work's version; when one
 * names its submission, the own job becomes a seeded `science` submission version's job, as
 * handshake-guard.spec.ts does, and the link is put back by cleanupMachineFixtures. When one names
 * its RUN_ID, each linked work version gets a check run the invoker started, and
 * the own and other jobs' payloads name their run and version, as a check's jobs do. The states a
 * suite names for the type (`options`, from `machine_fixtures`) are the states its jobs name.
 * Each job of a type with a token profile gets `token_details` at version 1 (`fixtureTokenDetails`).
 */
export async function seedMachineFixtures(
  placeholders: MachinePlaceholder[],
  /** Filled as jobs are seeded, so a caller can clean up after a failure part way. */
  fixtures: Map<string, MachineFixture> = new Map(),
  options: ReadonlyMap<string, MachineFixtureOptions> = new Map(),
): Promise<Map<string, MachineFixture>> {
  const prisma = await getLowLevelPrismaClient();
  const withWork = new Set(fixtureJobTypes(placeholders, 'work'));
  const withSubmission = new Set(fixtureJobTypes(placeholders, 'submission'));
  const withRun = new Set(fixtureJobTypes(placeholders, 'run'));
  for (const jobType of fixtureJobTypes(placeholders)) {
    const invoker = await createTestUser(SystemRole.USER);
    const unique = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    const slug = jobType.toLowerCase().replace(/_/g, '-');
    const fixture: MachineFixture = {
      jobType,
      jobId: `machine-${slug}-own-${unique}`,
      otherJobId: `machine-${slug}-other-${unique}`,
      finishedJobId: `machine-${slug}-finished-${unique}`,
      revokedJobId: `machine-${slug}-revoked-${unique}`,
      invokedBy: invoker.id,
      siteName: SITE_NAME,
      states: options.get(jobType)?.states,
    };
    // Recorded first, so a failure part way is still cleaned up
    fixtures.set(jobType, fixture);
    const job = { job_type: jobType, invoked_by_id: invoker.id };
    await seedJob(fixture.jobId, { ...job, status: JobStatus.RUNNING });
    await seedJob(fixture.otherJobId, { ...job, status: JobStatus.RUNNING });
    await seedJob(fixture.finishedJobId, { ...job, status: JobStatus.COMPLETED });
    await seedJob(fixture.revokedJobId, { ...job, status: JobStatus.RUNNING });
    // As bumpJobTokenVersion does: every token minted at version 1 stops verifying
    await prisma.job.update({
      where: { id: fixture.revokedJobId },
      data: { token_version: { increment: 1 } },
    });

    if (withWork.has(jobType)) {
      const own = await seedWork(invoker.id);
      seededWorks.set(fixture.jobId, [own]);
      const other = await seedWork(invoker.id);
      seededWorks.get(fixture.jobId)!.push(other);
      await linkJob(fixture.jobId, own.workVersionId);
      await linkJob(fixture.otherJobId, other.workVersionId);
      fixture.workId = own.workId;
      fixture.workVersionId = own.workVersionId;
      fixture.cdn = own.cdn;
      fixture.cdnKey = own.cdnKey;
      fixture.otherWorkId = other.workId;
      fixture.otherWorkVersionId = other.workVersionId;
      fixture.otherCdnKey = other.cdnKey;

      if (withRun.has(jobType)) {
        fixture.runId = await seedRun(own.workVersionId, invoker.id);
        fixture.otherRunId = await seedRun(other.workVersionId, invoker.id);
        for (const [id, workVersionId, runId] of [
          [fixture.jobId, own.workVersionId, fixture.runId],
          [fixture.otherJobId, other.workVersionId, fixture.otherRunId],
        ]) {
          await prisma.job.update({
            where: { id },
            data: { payload: { work_version_id: workVersionId, check_service_run_id: runId } },
          });
        }
      }
    }

    if (withSubmission.has(jobType)) {
      const where = { submission: { site: { name: SITE_NAME } } };
      const version =
        (await prisma.submissionVersion.findFirst({
          where: { ...where, job_id: null },
          select: { id: true, submission_id: true, job_id: true },
        })) ??
        (await prisma.submissionVersion.findFirstOrThrow({
          where,
          select: { id: true, submission_id: true, job_id: true },
        }));
      replacedSubmissionLinks.set(fixture.jobId, { versionId: version.id, jobId: version.job_id });
      await prisma.submissionVersion.update({
        where: { id: version.id },
        data: { job_id: fixture.jobId },
      });
      fixture.submissionId = version.submission_id;
    }

    // What a dispatch for exchange writes, so the exchange suite can exchange for them
    const profile = machineTokenProfiles().get(jobType);
    for (const [id, token_details] of fixtureTokenDetails(fixture, profile)) {
      await prisma.job.update({ where: { id }, data: { token_details } });
    }
  }
  return fixtures;
}

/** The token profiles of the core job types and of every extension the SCMS registers. */
export function machineTokenProfiles() {
  return getTokenProfiles(registerExtensionJobs(extensions));
}

let signing: Promise<MachineSigning> | undefined;

/**
 * The test config's handshake issuer and secret, its machine token keys and its identity audience, loaded once.
 */
function machineSigning(): Promise<MachineSigning> {
  signing ??= (async () => {
    const config = (await loadTestConfig()).fullConfig as unknown as AppConfig;
    const keys = await loadMachineTokenKeys(config);
    if (!keys)
      throw new Error('The test config has no api.machineTokens to mint machine tokens with');
    const audiences = (config as any).api?.platformIdentity?.audiences;
    return {
      handshakeIssuer: testSigning.handshakeIssuer,
      handshakeSecret: testSigning.handshakeSecret,
      keys,
      profiles: machineTokenProfiles(),
      // The audience the test server accepts for a worker identity token
      identityAudience: Array.isArray(audiences) ? audiences[0] : undefined,
    };
  })();
  return signing;
}

/** Mints every token the suites name, with the test config's handshake issuer and secret and its machine token keys. */
export async function machinePlaceholderValues(
  placeholders: MachinePlaceholder[],
  fixtures: Map<string, MachineFixture>,
): Promise<Map<string, string>> {
  return mintPlaceholderValues(placeholders, fixtures, await machineSigning());
}

/**
 * The values for one row, as it runs: the seeded values, with the tokens the row names minted
 * again now (`placeholderValuesForRow`), so a late suite in a long sweep gets the same tokens an
 * early one does.
 */
export async function machineValuesForRow(
  texts: (string | undefined)[],
  placeholders: MachinePlaceholder[],
  seeded: ReadonlyMap<string, string>,
  fixtures: Map<string, MachineFixture>,
): Promise<ReadonlyMap<string, string>> {
  if (placeholders.length === 0) return seeded;
  return placeholderValuesForRow(texts, placeholders, seeded, fixtures, await machineSigning());
}

/** Puts back the submission links, then deletes the jobs (their LinkedJob rows go with them) and the users. */
export async function cleanupMachineFixtures(fixtures: Map<string, MachineFixture>): Promise<void> {
  const prisma = await getLowLevelPrismaClient();
  for (const fixture of fixtures.values()) {
    const replaced = replacedSubmissionLinks.get(fixture.jobId);
    if (replaced) {
      await prisma.submissionVersion
        .update({ where: { id: replaced.versionId }, data: { job_id: replaced.jobId } })
        .catch((error: unknown) => console.error('Could not restore a submission link', error));
      replacedSubmissionLinks.delete(fixture.jobId);
    }
    for (const id of [
      fixture.jobId,
      fixture.otherJobId,
      fixture.finishedJobId,
      fixture.revokedJobId,
    ]) {
      await deleteJob(id).catch((error: unknown) =>
        console.error(`Could not delete machine fixture job ${id}`, error),
      );
    }
    for (const { workId, workVersionId } of seededWorks.get(fixture.jobId) ?? []) {
      await prisma.linkedJob.deleteMany({ where: { work_version_id: workVersionId } });
      await prisma.workVersion.deleteMany({ where: { id: workVersionId } });
      await prisma.workUser.deleteMany({ where: { work_id: workId } });
      await prisma.work.deleteMany({ where: { id: workId } });
    }
    seededWorks.delete(fixture.jobId);
    await cleanupTestUser(fixture.invokedBy);
  }
}
