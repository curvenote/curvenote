/**
 * Contract: a worker whose profile grants only `update` on its own job, holding a real
 * job token, drives its job through the scms-tasks client against the real `PATCH /v1/jobs/:jobId`
 * and renews its token at `POST /v1/jobs/:jobId/token`. Needs Postgres and the test server: run
 * with `bun run test:e2e:contracts`.
 *
 * The profile is declared here (job `update` only, renewable, an hour), for a CONVERTER_TASK job so
 * the server knows the type has a profile and that it renews. The token names fewer grants than the
 * core profile would, which the server accepts: it checks the grants the token carries.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import type { TokenProfile } from '@curvenote/scms-core';
import {
  cleanupContractJobs,
  fakeExpressResponse,
  jobStatus,
  jobUrl,
  mintFor,
  scmsClient,
  seedContractJob,
  type ContractFixture,
} from './harness';

const JOB_ONLY_PROFILE: TokenProfile = {
  jobType: 'CONVERTER_TASK',
  client: 'contract-worker',
  ttlSeconds: 3600,
  renewable: true,
  details: (job) => [{ type: 'job', id: job.id, actions: ['update'] }],
};

let fixture: ContractFixture;
let token: string;

beforeAll(async () => {
  fixture = await seedContractJob({ type: 'CONVERTER_TASK', status: JobStatus.QUEUED });
  token = await mintFor(fixture, JOB_ONLY_PROFILE);
});

afterAll(async () => {
  await cleanupContractJobs();
});

describe('jobs API contract: a job-only worker profile', () => {
  test('must not: GET its own job (401)', async () => {
    const response = await fetch(jobUrl(fixture.jobId), {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });

  test('must not: PATCH another job (403)', async () => {
    const res = fakeExpressResponse();
    await scmsClient(token, fixture, fixture.otherJobId).jobs.running(res as any, 'not mine');
    // The client reports a refused PATCH by answering its caller with the error
    expect(res.body?.errors?.[0]).toMatch(/403/);
    expect(await jobStatus(fixture.otherJobId)).toBe(JobStatus.QUEUED);
  });

  test("the client PATCHes RUNNING then COMPLETED with the worker's real calls", async () => {
    const client = scmsClient(token, fixture);
    const running = fakeExpressResponse();
    await client.jobs.running(running as any, 'started');
    expect(running.body).toBeUndefined();
    expect(await jobStatus(fixture.jobId)).toBe(JobStatus.RUNNING);

    // Renewal returns a token the next PATCH accepts
    const renewal = await fetch(`${jobUrl(fixture.jobId)}/token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(renewal.status).toBe(200);
    expect(renewal.headers.get('cache-control')).toBe('no-store');
    const renewed = (await renewal.json()) as { token: string; expires_at: number };
    expect(renewed.token).not.toBe(token);
    expect(renewed.expires_at).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const completed = fakeExpressResponse();
    await scmsClient(renewed.token, fixture).jobs.completed(completed as any, 'done', { ok: true });
    expect(completed.statusCode).toBe(200);
    expect(completed.body).toBeUndefined();
    expect(await jobStatus(fixture.jobId)).toBe(JobStatus.COMPLETED);
  });

  test('once its job is finished, the token neither updates nor renews (401)', async () => {
    const response = await fetch(jobUrl(fixture.jobId), {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: JobStatus.RUNNING }),
    });
    expect(response.status).toBe(401);
    const renewal = await fetch(`${jobUrl(fixture.jobId)}/token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(renewal.status).toBe(401);
  });
});
