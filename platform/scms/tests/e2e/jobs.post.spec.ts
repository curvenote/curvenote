import { describe, test, expect, beforeAll } from 'vitest';
import { expectJob, expectStatus, getToken, users } from './helpers';

describe('jobs.post', () => {
  let headers: Record<string, string> = {};
  beforeAll(async () => {
    headers = {
      Authorization: `Bearer ${await getToken(users.support)}`,
      'content-type': 'application/json',
    };
  });
  test('POST /jobs - 401 without a user', async () => {
    await expectStatus(401, 'jobs', {
      method: 'POST',
      body: JSON.stringify({ job_type: 'CHECK', payload: {} }),
      headers: { 'content-type': 'application/json' },
    });
  });
  test('POST /jobs - bad request - unknown job_type', async () => {
    const resp = await expectStatus(400, 'jobs', {
      method: 'POST',
      body: JSON.stringify({ job_type: { not: 'string' }, payload: {} }),
      headers,
    });
    expect(resp.statusText).toMatch(/^job_type must be /);
  });
  test('POST /jobs - bad request - missing payload', async () => {
    const resp = await expectStatus(400, 'jobs', {
      method: 'POST',
      body: JSON.stringify({ job_type: 'CHECK' }),
      headers,
    });
    expect(resp.statusText).toContain('a payload object is required');
  });
  test('POST /jobs - bad request - no body', async () => {
    const resp = await expectStatus(400, 'jobs', { method: 'POST', headers });
    expect(resp.statusText).toEqual('invalid request body');
  });
  test('POST /jobs - bad request - empty body', async () => {
    const resp = await expectStatus(400, 'jobs', {
      method: 'POST',
      body: JSON.stringify({}),
      headers,
    });
    expect(resp.statusText).toContain('a payload object is required');
  });
  test('POST /jobs - creates a CHECK job by default', async () => {
    const payload = {
      // This status is just in the job payload; it should not affect actual status
      status: 'some status code',
      url: 'https://example.com',
    };
    const resp = await expectStatus(201, 'jobs', {
      method: 'POST',
      body: JSON.stringify({ payload }),
      headers,
    });
    const created = (await resp.json()) as { id: string; job_type: string };
    expect(created).toMatchObject({ id: expect.any(String), job_type: 'CHECK' });
    const job = await expectStatus(200, `jobs/${created.id}`, { headers });
    expectJob(await job.json(), { payload });
  });
});
