/**
 * Flow 4: PUBLISH and UNPUBLISH run in process, re-checking the invoking user (`inProcess: recheck`), beside the legacy behaviour (`inProcess: legacy`, the default).
 *
 * A site admin (session token) asks to publish (or unpublish) a submission through the API
 * (PUT /v1/sites/:site/submissions/:id/publish), which checks their scopes, starts the workflow
 * transition and enqueues the job on the real queue. Before the queue runs it, the user loses their
 * role on the site, or their account is disabled. The real consumer (in the test process, its
 * `inProcess` flag set per test) runs the handler: under recheck the job fails naming the reason
 * and nothing is published; under legacy the enqueue-time check stands and it publishes. The happy
 * path publishes under both, so going back to the default keeps every queued job running.
 *
 * Needs pgmq (CI). Stubbed: storage (the submission's asset folder reads as absent); the content
 * is on an external CDN, so no file moves.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { Folder } from '@curvenote/scms-server';
import { jobRow } from './harness/jobs';
import { captureLogs, expectNoTokenInLogs, logMark } from './harness/logs';
import { useServerProfile, withApi } from './harness/profile';
import { describeWithQueue, drainJob, pauseServerDrain } from './harness/queue';
import {
  SITE,
  SITE_ADMIN,
  createSubmission,
  disableUser,
  publishingJobFor,
  removeSiteRoles,
  submissionVersionRow,
} from './harness/sites';
import { api, createFlowUser } from './harness/users';

beforeAll(async () => {
  await useServerProfile('mixed');
  captureLogs();
  await pauseServerDrain();
  // Storage: the test config has no bucket. The submission's asset folder reads as absent, so
  // PUBLISH has none to copy and UNPUBLISH none to remove; the content itself is on an external
  // CDN, which no publishing job moves
  vi.spyOn(Folder.prototype, 'exists').mockResolvedValue(false);
});

afterAll(() => {
  vi.restoreAllMocks();
});

type Action = 'publish' | 'unpublish';
const JOB_TYPE: Record<Action, string> = { publish: 'PUBLISH', unpublish: 'UNPUBLISH' };
const FROM: Record<Action, 'PENDING' | 'PUBLISHED'> = {
  publish: 'PENDING',
  unpublish: 'PUBLISHED',
};
const TO: Record<Action, string> = { publish: 'PUBLISHED', unpublish: 'UNPUBLISHED' };

/** A site admin's submission and the publishing job their request queued. */
async function requested(action: Action) {
  const user = await createFlowUser({ siteRoles: SITE_ADMIN });
  const { submissionId, submissionVersionId } = await createSubmission(user.id, FROM[action]);
  const res = await api(`sites/${SITE}/submissions/${submissionId}/${action}`, {
    method: 'PUT',
    token: user.token,
    body: {},
  });
  expect(res.status, await res.clone().text()).toBe(200);
  const job = await publishingJobFor(submissionVersionId, JOB_TYPE[action]);
  expect(job.status).toBe(JobStatus.QUEUED);
  expect(job.invoked_by_id).toBe(user.id);
  return { user, submissionVersionId, jobId: job.id };
}

async function runQueue(jobId: string, inProcess: 'legacy' | 'recheck') {
  const { error } = await withApi({ 'machineTokenFormats.inProcess': inProcess }, () =>
    drainJob(jobId),
  );
  expect(error).toBeUndefined();
  return jobRow(jobId);
}

async function expectNotPublished(submissionVersionId: string, action: Action) {
  const version = await submissionVersionRow(submissionVersionId);
  expect(version.status).toBe(FROM[action]);
}

describeWithQueue.each(['publish', 'unpublish'] as Action[])('%s, run in process', (action) => {
  describe('inProcess: recheck', () => {
    test('the happy path: the job completes and the submission moves', async () => {
      const mark = logMark();
      const { user, submissionVersionId, jobId } = await requested(action);
      const job = await runQueue(jobId, 'recheck');
      expect(job.status, job.messages.join(' | ')).toBe(JobStatus.COMPLETED);
      expect((await submissionVersionRow(submissionVersionId)).status).toBe(TO[action]);
      expectNoTokenInLogs([user.token], mark);
    });

    test('the user loses the site role before the queue runs: the job fails naming the scopes, nothing moves', async () => {
      const { user, submissionVersionId, jobId } = await requested(action);
      await removeSiteRoles(user.id);
      const job = await runQueue(jobId, 'recheck');
      expect(job.status).toBe(JobStatus.FAILED);
      expect(job.messages.join(' ')).toMatch(
        /no longer holds site:submissions:update and site:submissions:publishing on site science/,
      );
      await expectNotPublished(submissionVersionId, action);
    });

    test('the user is disabled before the queue runs: the job fails naming the account state, nothing moves', async () => {
      const { user, submissionVersionId, jobId } = await requested(action);
      await disableUser(user.id);
      const job = await runQueue(jobId, 'recheck');
      expect(job.status).toBe(JobStatus.FAILED);
      expect(job.messages.join(' ')).toMatch(/account is disabled/);
      await expectNotPublished(submissionVersionId, action);
    });
  });

  describe('inProcess: legacy (the default)', () => {
    test('the happy path completes as under recheck', async () => {
      const { submissionVersionId, jobId } = await requested(action);
      const job = await runQueue(jobId, 'legacy');
      expect(job.status, job.messages.join(' | ')).toBe(JobStatus.COMPLETED);
      expect((await submissionVersionRow(submissionVersionId)).status).toBe(TO[action]);
    });

    test('a site role lost after the enqueue does not stop the job', async () => {
      const { user, submissionVersionId, jobId } = await requested(action);
      await removeSiteRoles(user.id);
      const job = await runQueue(jobId, 'legacy');
      if (action === 'unpublish') {
        expect(job.status).toBe(JobStatus.COMPLETED);
        expect((await submissionVersionRow(submissionVersionId)).status).toBe(TO[action]);
      } else {
        // PUBLISH transfers the files, then fails at the slug update, which checks the user itself
        expect(job.messages).toContain('Files transferred to new location');
        expect(job.status).toBe(JobStatus.FAILED);
        expect(job.messages.join(' ')).toMatch(/cannot update slug/);
      }
    });
  });
});
