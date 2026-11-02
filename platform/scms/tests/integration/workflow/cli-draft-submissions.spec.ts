/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, beforeEach, vi } from 'vitest';
import type { SiteRole } from '@curvenote/scms-db';
import { getPrismaClient, sites } from '@curvenote/scms-server';
import { uuidv7 } from 'uuidv7';
import { createTestData, type TestData } from '../helpers/mocks';
import { setupVercelMocks } from '../helpers/mock-vercel';

let apiSiteName = '';

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    withAPISiteContext: vi.fn(async () => ({ site: { name: apiSiteName } })),
  };
});

const { loader: workKeyLoader } =
  await import('../../../app/routes/api/v1.sites.$siteName.submissions.key.$keyName');

describe('Submissions made by `curvenote submit --draft`', () => {
  let testData: TestData;
  let workKey: string;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
    setupVercelMocks();
    workKey = `fgfr-preprint-${uuidv7()}`;
    apiSiteName = testData.siteName;
    const prisma = await getPrismaClient();
    await prisma.work.update({ where: { id: testData.workId }, data: { key: workKey } });
  });

  async function submitFromCli(draft: boolean) {
    return sites.submissions.create(
      testData.context,
      [],
      testData.workVersionId,
      testData.kindId,
      draft,
      undefined,
      testData.collectionId,
    );
  }

  async function statusesOf(submissionId: string) {
    const prisma = await getPrismaClient();
    const versions = await prisma.submissionVersion.findMany({
      where: { submission_id: submissionId },
      select: { status: true },
    });
    return versions.map((version) => version.status);
  }

  async function addVersion(submissionId: string, status: string) {
    const prisma = await getPrismaClient();
    const now = new Date().toISOString();
    await prisma.submissionVersion.create({
      data: {
        id: uuidv7(),
        date_created: now,
        date_modified: now,
        status,
        submission: { connect: { id: submissionId } },
        work_version: { connect: { id: testData.workVersionId } },
        submitted_by: { connect: { id: testData.userId } },
      },
    });
  }

  async function workKeyExists() {
    const result = await workKeyLoader({
      params: { siteName: testData.siteName, keyName: workKey },
    } as any);
    return result.exists;
  }

  async function listedIds(includeDraftOnlySubmissions?: boolean) {
    const items = await sites.submissions.dbListSubmissions(
      { site: { is: { name: testData.siteName } } },
      undefined,
      undefined,
      { includeDraftOnlySubmissions },
    );
    return items.map((item) => item.id);
  }

  test('a CLI draft is stored as INCOMPLETE', async () => {
    const dto = await submitFromCli(true);
    expect(await statusesOf(dto.id)).toEqual(['INCOMPLETE']);
  });

  test('a CLI submission without draft is stored as PENDING', async () => {
    const dto = await submitFromCli(false);
    expect(await statusesOf(dto.id)).toEqual(['PENDING']);
  });

  test('a submission whose only version is INCOMPLETE is left out of the key listing', async () => {
    const dto = await submitFromCli(true);
    expect(await listedIds()).not.toContain(dto.id);
  });

  test('the drafts opt-in still lists a submission whose only version is INCOMPLETE', async () => {
    const dto = await submitFromCli(true);
    expect(await listedIds(true)).toContain(dto.id);
  });

  test('a submission with a PENDING and an INCOMPLETE version stays listed', async () => {
    const dto = await submitFromCli(false);
    await addVersion(dto.id, 'INCOMPLETE');
    expect(await listedIds()).toContain(dto.id);
  });

  test('the work key is free while its only submission on the site is INCOMPLETE', async () => {
    const dto = await submitFromCli(true);
    expect(await workKeyExists()).toBe(false);
    await addVersion(dto.id, 'PENDING');
    expect(await workKeyExists()).toBe(true);
  });
});
