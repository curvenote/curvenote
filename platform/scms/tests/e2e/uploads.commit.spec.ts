// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { uuidv7 } from 'uuidv7';
import { getLowLevelPrismaClient, SystemRole } from '@curvenote/scms-db';
import { createTestUser, getToken, loadTestConfig } from './helpers';
import science from '../../../../prisma/data.test/science.json';

/**
 * `POST /v1/uploads/commit` writes into a `cdnKey` only when the caller
 * may.
 *
 * The seeded work versions' keys are not UUIDs (the body schema refuses them), so this gives the
 * seeded science work a version whose key is a UUID, on a bucket of the test config, and commits
 * into it as a signed-in user with no role on that work. A fresh key is still open to that user
 * (the CLI commits before the work exists). The same user can't name that key on a new work, and
 * can with a fresh one. Proven with real tokens in
 * packages/scms-server/tests/uploads/commitAccess.test.ts.
 */

const BASE = 'http://localhost:3032';
const prisma = await getLowLevelPrismaClient();
const [crv] = science.works;
const now = () => new Date().toISOString();

const { api } = (await loadTestConfig()).fullConfig as any;
const cdn: string = api.knownBucketInfoMap.prv.cdn;
const usedKey = uuidv7();
const versionId = uuidv7();
let outsiderToken = '';

async function commit(cdnKey: string) {
  return fetch(`${BASE}/v1/uploads/commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${outsiderToken}` },
    body: JSON.stringify({ cdn, cdnKey, files: [] }),
  });
}

beforeAll(async () => {
  const outsider = await createTestUser(SystemRole.USER);
  outsiderToken =
    (await getToken({
      id: outsider.id,
      email: outsider.email ?? `${outsider.id}@example.com`,
      email_verified: true,
      display_name: outsider.display_name ?? 'Test',
    } as never)) ?? '';
  await prisma.workVersion.create({
    data: {
      id: versionId,
      date_created: now(),
      date_modified: now(),
      title: 'E2E: a version whose key is a UUID',
      authors: [],
      cdn,
      cdn_key: usedKey,
      work_id: crv.id,
    },
  });
});

afterAll(async () => {
  await prisma.workVersion.delete({ where: { id: versionId } }).catch(() => undefined);
});

describe('POST /v1/uploads/commit', () => {
  test("a user with no role on a work can't commit into its version's key", async () => {
    const resp = await commit(usedKey);
    expect(resp.status).toBe(403);
  });

  test("a user can't attach another work's key to a new work; the owner keeps it", async () => {
    const resp = await fetch(`${BASE}/v1/works`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${outsiderToken}` },
      body: JSON.stringify({ cdn, cdn_key: usedKey, contains: ['files'], title: 'Claim' }),
    });
    expect(resp.status).toBe(403);
    expect(await prisma.workVersion.count({ where: { cdn_key: usedKey } })).toBe(1);
  });

  test('a new work with a fresh key (the CLI case) is created', async () => {
    const freshKey = uuidv7();
    const resp = await fetch(`${BASE}/v1/works`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${outsiderToken}` },
      body: JSON.stringify({ cdn, cdn_key: freshKey, contains: ['files'], title: 'Fresh' }),
    });
    expect(resp.status).toBe(201);
    const created = await prisma.workVersion.findFirst({ where: { cdn_key: freshKey } });
    expect(created).not.toBeNull();
    if (created) {
      await prisma.activity.deleteMany({ where: { work_id: created.work_id } });
      await prisma.workUser.deleteMany({ where: { work_id: created.work_id } });
      await prisma.workVersion.deleteMany({ where: { work_id: created.work_id } });
      await prisma.work.delete({ where: { id: created.work_id } }).catch(() => undefined);
    }
  });

  test('the CLI case: a fresh key no work version uses is still open to a signed-in user', async () => {
    const resp = await commit(uuidv7());
    expect(resp.status).not.toBe(401);
    expect(resp.status).not.toBe(403);
  });
});
