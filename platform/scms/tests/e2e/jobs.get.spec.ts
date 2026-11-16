import { describe, test, beforeAll, beforeEach, afterEach } from 'vitest';
import {
  deleteJob,
  expectJob,
  expectStatus,
  expectSuccess,
  getToken,
  seedJob,
  users,
} from './helpers';

const id = 'existent-get-id';

describe('jobs.get', () => {
  let headers: Record<string, string> = {};
  beforeAll(async () => {
    headers = { Authorization: `Bearer ${await getToken(users.support)}` };
  });
  beforeEach(async () => {
    await seedJob(id);
  });
  afterEach(async () => {
    await deleteJob(id);
  });
  test('GET /jobs/id - non-existent id', async () => {
    await expectStatus(404, 'jobs/non-existent-id', { headers });
  });
  test('GET /jobs/id - existent id', async () => {
    const resp = await expectSuccess(`jobs/${id}`, { headers });
    expectJob(await resp.json(), { payload: { test: 'payload' } });
  });
});
