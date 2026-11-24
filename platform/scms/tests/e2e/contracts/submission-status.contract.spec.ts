/**
 * Contract: the submission status route with a job token whose submission detail names
 * the states its job may set. A worker's real client (`SCMSClient` from scms-tasks, `putStatus` as
 * the deposit worker sends it) against the real route of the test server, with a real signed token.
 * Needs Postgres and the test server: run with `bun run test:e2e:contracts`.
 *
 * The token's type is a worker type the test server registers a token profile for (the first one
 * an extension registers, found at run time: the route verifies only types with a profile), and its
 * details come from a test profile: job update, and status:write on its submission with two
 * states. The submission is a fresh one on the seeded site, in a SIMPLE collection, whose version
 * is the job's. Every refusal is decided by the token: a state it does not name is 403 whatever the
 * body says, and it reaches no other route.
 *
 * Storage: the test config's storage is a placeholder; the route commits the change, then its asset
 * sync fails there (500). The rows prove the commit; with real storage the answer is 200.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import type { ProfileJob, TokenProfile } from '@curvenote/scms-core';
import {
  CORE_TOKEN_PROFILES,
  getTokenProfiles,
  registerExtensionJobs,
} from '@curvenote/scms-server';
import { extensions } from '../../../app/extensions/server';
import {
  BASE_URL,
  claimsOf,
  cleanupContractJobs,
  fakeExpressResponse,
  hasPlaceholderStorage,
  linkSubmissionVersion,
  mintFor,
  profileJobFor,
  scmsClient,
  seedContractJob,
  seedSubmission,
  submissionVersionState,
  type ContractFixture,
} from './harness';

const STATES = ['INCOMPLETE', 'REJECTED'];

/** A worker type the test server verifies (it has a token profile), not a core one. */
const WORKER_TYPE = [...getTokenProfiles(registerExtensionJobs(extensions)).keys()].find(
  (type) => !(type in CORE_TOKEN_PROFILES),
);

function statusProfile(jobType: string): TokenProfile {
  return {
    jobType,
    client: 'test-worker',
    ttlSeconds: 3600,
    renewable: false,
    details: (job) => [
      { type: 'job', id: job.id, actions: ['update'] },
      {
        type: 'submission',
        id: job.submissionId!,
        actions: ['status:write'],
        states: job.states ?? [],
      },
    ],
  };
}

let fixture: ContractFixture;
let submission: { siteId: string; submissionId: string; versionId: string };
let profile: TokenProfile;
let placeholderStorage: boolean;

async function tokenFor(jobId: string): Promise<string> {
  const row = await profileJobFor(fixture, jobId);
  const job: ProfileJob & { tokenVersion: number } = {
    ...row,
    siteId: submission.siteId,
    submissionId: submission.submissionId,
    states: STATES,
  };
  return mintFor(fixture, profile, job);
}

const changed = () => (placeholderStorage ? 500 : 200);

beforeAll(async () => {
  if (!WORKER_TYPE) throw new Error('The test server registers no extension worker type');
  profile = statusProfile(WORKER_TYPE);
  placeholderStorage = await hasPlaceholderStorage();
  fixture = await seedContractJob({ type: WORKER_TYPE, status: JobStatus.RUNNING, ownWork: true });
  submission = await seedSubmission({
    invokedBy: fixture.invokedBy,
    workId: fixture.workId!,
    workVersionId: fixture.workVersionId!,
    jobId: fixture.jobId,
  });
  fixture.submissionId = submission.submissionId;
});

afterAll(async () => {
  await cleanupContractJobs();
});

describe('submission status contract: what a status worker calls', () => {
  test('the token names its submission and the two states', async () => {
    const details = claimsOf(await tokenFor(fixture.jobId)).authorization_details;
    expect(details).toContainEqual({
      type: 'submission',
      id: submission.submissionId,
      actions: ['status:write'],
      states: STATES,
    });
  });

  test('putStatus(the success state it names) changes the status, by the job’s invoker', async () => {
    const res = fakeExpressResponse();
    await scmsClient(await tokenFor(fixture.jobId), fixture).submissions.putStatus(
      'INCOMPLETE',
      'someone-else',
      res as any,
    );
    if (!placeholderStorage) expect(res.body).toBeUndefined();
    else expect(res.body?.errors?.[0]).toMatch(new RegExp(`\\b${changed()}\\b`));
    expect(await submissionVersionState(submission.versionId)).toEqual({
      status: 'INCOMPLETE',
      activityBy: fixture.invokedBy,
    });
  });

  test('putStatus(the failure state it names) on a second run changes the status', async () => {
    // The other job is RUNNING too; the version becomes its job, as a retried deposit's does
    await linkSubmissionVersion(submission.versionId, fixture.otherJobId);
    const res = fakeExpressResponse();
    await scmsClient(
      await tokenFor(fixture.otherJobId),
      fixture,
      fixture.otherJobId,
    ).submissions.putStatus('REJECTED', fixture.invokedBy, res as any);
    expect((await submissionVersionState(submission.versionId)).status).toBe('REJECTED');
    await linkSubmissionVersion(submission.versionId, fixture.jobId);
  });

  test('must not: putStatus(another workflow state) is 403 and changes nothing', async () => {
    const before = await submissionVersionState(submission.versionId);
    const res = fakeExpressResponse();
    await scmsClient(await tokenFor(fixture.jobId), fixture).submissions.putStatus(
      'PENDING',
      fixture.invokedBy,
      res as any,
    );
    expect(res.body?.errors?.[0]).toMatch(/\b403\b/);
    expect(await submissionVersionState(submission.versionId)).toEqual(before);
  });

  test('must not: uploads stage is 403 (no upload grant)', async () => {
    const stage = await fetch(`${BASE_URL}/v1/uploads/stage`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await tokenFor(fixture.jobId)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files: [] }),
    });
    expect(stage.status).toBe(403);
  });
});
