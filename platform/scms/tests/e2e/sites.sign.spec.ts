// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { uuidv7 } from 'uuidv7';
import { getLowLevelPrismaClient, SiteRole, SystemRole } from '@curvenote/scms-db';
import { createTestUser, getToken, users } from './helpers';
import science from '../../../../prisma/data.test/science.json';

/**
 * `POST /v1/sites/:siteName/sign` signs only a prefix under the
 * `cdn_key` of a work version the caller may read on that site.
 *
 * The seeded keys are `tests/<uuid>`, not a bare UUID, so this makes a draft submission to the
 * private site whose version's key is a UUID on the test config's private CDN
 * (`prv.curvenote.example`, .app-config.secrets.test.yml), and a science work version with a UUID key.
 * The caller is an admin of the private site (it holds `site:submissions:create`, which the route
 * needs for a private site, and `site:submissions:read`). Proven with real tokens in
 * packages/scms-server/tests/sites/signAccess.test.ts.
 */

const BASE = 'http://localhost:3032';
const CDN = 'https://prv.curvenote.example/';
const prisma = await getLowLevelPrismaClient();
const [crv] = science.works;
const now = () => new Date().toISOString();

const ownKey = uuidv7();
const otherKey = uuidv7();
const ids = {
  work: uuidv7(),
  ownVersion: uuidv7(),
  otherVersion: uuidv7(),
  submission: uuidv7(),
  submissionVersion: uuidv7(),
};
let token = '';

async function sign(baseUrl: string) {
  return fetch(`${BASE}/v1/sites/private/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ baseUrl }),
  });
}

beforeAll(async () => {
  const admin = await createTestUser(SystemRole.USER, {
    siteRoles: [{ siteName: 'private', role: SiteRole.ADMIN }],
  });
  token =
    (await getToken({
      id: admin.id,
      email: admin.email ?? `${admin.id}@example.com`,
      email_verified: true,
      display_name: admin.display_name ?? 'Test',
    } as never)) ?? '';

  const seeded = await prisma.submission.findFirstOrThrow({
    where: { site: { name: 'private' } },
    select: { site_id: true, kind_id: true, collection_id: true },
  });
  const stamp = { date_created: now(), date_modified: now() };
  await prisma.work.create({ data: { id: ids.work, ...stamp, created_by_id: users.support.id } });
  await prisma.workVersion.create({
    data: {
      id: ids.ownVersion,
      ...stamp,
      title: 'E2E: a private submission whose key is a UUID',
      authors: [],
      cdn: CDN,
      cdn_key: ownKey,
      work_id: ids.work,
    },
  });
  await prisma.submission.create({
    data: {
      id: ids.submission,
      ...stamp,
      submitted_by_id: users.support.id,
      site_id: seeded.site_id,
      kind_id: seeded.kind_id,
      collection_id: seeded.collection_id,
      work_id: ids.work,
    },
  });
  await prisma.submissionVersion.create({
    data: {
      id: ids.submissionVersion,
      ...stamp,
      status: 'DRAFT',
      work_version_id: ids.ownVersion,
      submitted_by_id: users.support.id,
      submission_id: ids.submission,
    },
  });
  // A science work version: not on the private site
  await prisma.workVersion.create({
    data: {
      id: ids.otherVersion,
      ...stamp,
      title: 'E2E: another site’s key',
      authors: [],
      cdn: CDN,
      cdn_key: otherKey,
      work_id: crv.id,
    },
  });
});

afterAll(async () => {
  await prisma.submissionVersion.deleteMany({ where: { id: ids.submissionVersion } });
  await prisma.submission.deleteMany({ where: { id: ids.submission } });
  await prisma.workVersion.deleteMany({
    where: { id: { in: [ids.ownVersion, ids.otherVersion] } },
  });
  await prisma.work.deleteMany({ where: { id: ids.work } });
});

describe('POST /v1/sites/:siteName/sign', () => {
  test('the private CDN root is refused', async () => {
    expect((await sign(CDN)).status).toBe(400);
  });

  test('a configured host inside another URL is refused', async () => {
    expect((await sign(`https://evil.test/?h=prv.curvenote.example/${ownKey}/`)).status).toBe(400);
  });

  test("another site's work version key is refused", async () => {
    expect((await sign(`${CDN}${otherKey}/`)).status).toBe(403);
  });

  test("the site's own submission key is signed", async () => {
    const resp = await sign(`${CDN}${ownKey}/`);
    expect(resp.status).toBe(200);
    expect(await resp.text()).toContain('URLPrefix=');
  });
});
