/**
 * Contract: a design contract for the external CHECK worker. No client for it is in the
 * repository, so this drives the scms-tasks jobs handler, which issues the `PATCH job_url` the
 * CHECK handler's design hands the worker, with a real job token minted with the core CHECK
 * profile (job `update` only, not renewable). Needs Postgres and the test server: run with
 * `bun run test:e2e:contracts`.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { CORE_TOKEN_PROFILES } from '@curvenote/scms-server';
import {
  claimsOf,
  cleanupContractJobs,
  fakeExpressResponse,
  jobStatus,
  jobUrl,
  mintFor,
  scmsClient,
  seedContractJob,
  type ContractFixture,
} from './harness';

let fixture: ContractFixture;
let token: string;

beforeAll(async () => {
  fixture = await seedContractJob({ type: 'CHECK', status: JobStatus.QUEUED, submission: true });
  token = await mintFor(fixture, CORE_TOKEN_PROFILES.CHECK);
});

afterAll(async () => {
  await cleanupContractJobs();
});

describe('CHECK contract (design: no in-repo worker)', () => {
  test('the token carries job update only', () => {
    expect(claimsOf(token).authorization_details).toEqual([
      { type: 'job', id: fixture.jobId, actions: ['update'] },
    ]);
  });

  test('must not: GET its job (401, not opted in)', async () => {
    const response = await fetch(jobUrl(fixture.jobId), {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });

  test('must not: PUT a submission status (refused)', async () => {
    const res = fakeExpressResponse();
    await scmsClient(token, fixture).submissions.putStatus(
      'PUBLISHED',
      fixture.invokedBy,
      res as any,
    );
    // 401 while the status route has not opted in to job tokens; 403 once it has, since
    // REFUSED_JOB_TYPES includes CHECK and the profile holds no submission grant
    expect(res.body?.errors?.[0]).toMatch(/\b40[13]\b/);
  });

  test('must not: renew its token (401, CHECK is not renewable)', async () => {
    const response = await fetch(`${jobUrl(fixture.jobId)}/token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });

  test('must not: stage uploads (403, no upload grant)', async () => {
    const response = await fetch(
      `${jobUrl(fixture.jobId).replace(/\/jobs\/.*$/, '')}/uploads/stage`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: [] }),
      },
    );
    expect(response.status).toBe(403);
  });

  test('PATCH RUNNING then COMPLETED (200 each)', async () => {
    const client = scmsClient(token, fixture);
    const running = fakeExpressResponse();
    await client.jobs.running(running as any, 'checking');
    expect(running.body).toBeUndefined();
    expect(await jobStatus(fixture.jobId)).toBe(JobStatus.RUNNING);
    // The client never tries to renew a CHECK token it holds for under an hour
    expect(client.currentToken()).toBe(token);

    const completed = fakeExpressResponse();
    await client.jobs.completed(completed as any, 'checked', { ok: true });
    expect(completed.statusCode).toBe(200);
    expect(await jobStatus(fixture.jobId)).toBe(JobStatus.COMPLETED);
  });
});
