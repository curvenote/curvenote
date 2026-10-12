/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, beforeEach } from 'vitest';
import type { SiteRole } from '@curvenote/scms-db';
import { getPrismaClient, jobs, registerExtensionJobs, sites } from '@curvenote/scms-server';
import type { Workflow } from '@curvenote/scms-core';
import { getWorkflows, KnownJobTypes } from '@curvenote/scms-core';
import { uuidv7 } from 'uuidv7';
import type { Config } from '@/types/app-config';
import { extensions } from '../../../app/extensions/server';
import { createTestData, type TestData } from '../helpers/mocks';
import { setupVercelMocks } from '../helpers/mock-vercel';
import { setupMockStorage } from '../helpers/mock-storage';

type RegistrationStatus = 'REGISTERED' | 'SUBMITTING' | 'FAILED';

describe('Registered DOI guard', () => {
  let testData: TestData;
  let simple: Workflow;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
    setupVercelMocks();
    setupMockStorage();
    simple = getWorkflows({ app: { extensions: {} } } as Config, [])['SIMPLE'];

    const prisma = await getPrismaClient();
    await prisma.site.update({
      where: { id: testData.siteId },
      data: { default_workflow: 'SIMPLE' },
    });
    testData.context.site.default_workflow = 'SIMPLE';
  });

  async function publishedVersion() {
    const dto = (await sites.submissions.versions.create(
      testData.context,
      [],
      testData.submissionId,
      testData.workVersionId,
    )) as { id: string };
    const prisma = await getPrismaClient();
    await prisma.submissionVersion.update({
      where: { id: dto.id },
      data: { status: 'PUBLISHED' },
    });
    const version = await sites.submissions.versions.dbGetSubmissionVersionForTransition({
      id: dto.id,
    });
    if (!version) throw new Error('submission version not found');
    return version;
  }

  async function registration(status: RegistrationStatus) {
    const prisma = await getPrismaClient();
    const now = new Date().toISOString();
    const doi = `10.62329/${uuidv7().slice(-8)}`;
    await prisma.doiRegistration.create({
      data: {
        id: uuidv7(),
        date_created: now,
        date_modified: now,
        submission_id: testData.submissionId,
        site_id: testData.siteId,
        doi,
        prefix: '10.62329',
        content_type: 'PREPRINT',
        status,
      },
    });
    return doi;
  }

  async function makeSystemAdmin() {
    const prisma = await getPrismaClient();
    await prisma.user.update({ where: { id: testData.userId }, data: { system_role: 'ADMIN' } });
    (testData.context.user as { system_role: string }).system_role = 'ADMIN';
  }

  async function pendingVersion() {
    const dto = (await sites.submissions.versions.create(
      testData.context,
      [],
      testData.submissionId,
      testData.workVersionId,
    )) as { id: string };
    const version = await sites.submissions.versions.dbGetSubmissionVersionForTransition({
      id: dto.id,
    });
    if (!version) throw new Error('submission version not found');
    return version;
  }

  async function rejection(promise: Promise<unknown>) {
    return promise.then(
      () => undefined,
      (e: unknown) => e,
    );
  }

  async function expectRefused(promise: Promise<unknown>) {
    const err = await rejection(promise);
    expect(err).toBeInstanceOf(Response);
    expect((err as Response).status).toBe(409);
  }

  async function expectJobQueued(submissionVersionId: string, jobType: string) {
    const prisma = await getPrismaClient();
    const version = await prisma.submissionVersion.findUnique({
      where: { id: submissionVersionId },
    });
    const jobId = (version?.transition as { state?: { jobId?: string } } | null)?.state?.jobId;
    expect(jobId).toBeDefined();
    const job = await prisma.job.findUnique({ where: { id: jobId! } });
    expect(job?.job_type).toBe(jobType);
  }

  test('a registered DOI blocks unpublishing and nothing is written', async () => {
    const version = await publishedVersion();
    await registration('REGISTERED');

    await expectRefused(
      sites.submissions.versions.transition(testData.context, version, simple, 'UNPUBLISHED'),
    );

    const prisma = await getPrismaClient();
    const after = await prisma.submissionVersion.findUnique({ where: { id: version.id } });
    expect(after?.status).toBe('PUBLISHED');
    expect(after?.transition).toBeNull();
    const started = await prisma.activity.count({
      where: {
        submission_version_id: version.id,
        activity_type: 'SUBMISSION_VERSION_TRANSITION_STARTED',
      },
    });
    expect(started).toBe(0);
  });

  test('a DOI being registered blocks retracting', async () => {
    const version = await publishedVersion();
    await registration('SUBMITTING');

    await expectRefused(
      sites.submissions.versions.transition(testData.context, version, simple, 'RETRACTED'),
    );
  });

  test('a version can be unpublished while another one stays published', async () => {
    const older = await publishedVersion();
    await publishedVersion();
    await registration('REGISTERED');

    await sites.submissions.versions.transition(testData.context, older, simple, 'UNPUBLISHED');

    await expectJobQueued(older.id, KnownJobTypes.UNPUBLISH);
  });

  test('the last version left published is blocked while the other one is being unpublished', async () => {
    const older = await publishedVersion();
    const newer = await publishedVersion();
    await registration('REGISTERED');
    await sites.submissions.versions.transition(testData.context, older, simple, 'UNPUBLISHED');

    await expectRefused(
      sites.submissions.versions.transition(testData.context, newer, simple, 'UNPUBLISHED'),
    );
  });

  test('a failed registration does not block unpublishing', async () => {
    const version = await publishedVersion();
    await registration('FAILED');

    await sites.submissions.versions.transition(testData.context, version, simple, 'UNPUBLISHED');

    await expectJobQueued(version.id, KnownJobTypes.UNPUBLISH);
  });

  test('a system admin can unpublish a submission with a registered DOI', async () => {
    const version = await publishedVersion();
    await registration('REGISTERED');
    await makeSystemAdmin();

    await sites.submissions.versions.transition(testData.context, version, simple, 'UNPUBLISHED');

    await expectJobQueued(version.id, KnownJobTypes.UNPUBLISH);
  });

  test('the version lookup finds a live registration through any version of the submission', async () => {
    const version = await publishedVersion();
    expect(await sites.submissions.dbGetSubmissionVersionLiveDoi(version.id)).toBeNull();

    const doi = await registration('SUBMITTING');

    expect(await sites.submissions.dbGetSubmissionVersionLiveDoi(version.id)).toBe(doi);
  });

  test('publishing a new version of a submission with a registered DOI still works', async () => {
    await publishedVersion();
    await registration('REGISTERED');
    const next = await pendingVersion();

    await sites.submissions.versions.transition(testData.context, next, simple, 'PUBLISHED');

    await expectJobQueued(next.id, KnownJobTypes.PUBLISH);
  });

  test('an UNPUBLISH job requested directly is refused with a message naming the DOI', async () => {
    const version = await publishedVersion();
    const doi = await registration('REGISTERED');

    const err = await rejection(
      jobs.enqueueAndDispatchJob({
        job_id: uuidv7(),
        job_type: KnownJobTypes.UNPUBLISH,
        payload: { submission_version_id: version.id, site_id: testData.siteId },
        invoked_by_id: testData.userId,
      }),
    );

    expect((err as Response).status).toBe(409);
    expect((err as Response).statusText).toContain(doi);
  });

  test('an UNPUBLISH job that reaches the handler with a live DOI fails before touching files', async () => {
    const version = await publishedVersion();
    await registration('SUBMITTING');
    const handlers = await jobs.getHandlers(registerExtensionJobs(extensions));
    const jobId = uuidv7();

    await expectRefused(
      handlers[KnownJobTypes.UNPUBLISH](testData.context, {
        id: jobId,
        job_type: KnownJobTypes.UNPUBLISH,
        payload: {
          site_id: testData.siteId,
          user_id: testData.userId,
          submission_version_id: version.id,
          cdn: 'https://cdn.example.org',
          key: 'some-key',
        },
        invoked_by_id: testData.userId,
      }),
    );

    const prisma = await getPrismaClient();
    const after = await prisma.submissionVersion.findUnique({ where: { id: version.id } });
    expect(after?.status).toBe('PUBLISHED');
  });

  test('a submission with a DOI registration cannot be deleted, even a failed one', async () => {
    await registration('FAILED');
    const prisma = await getPrismaClient();

    const err = await prisma.submission.delete({ where: { id: testData.submissionId } }).then(
      () => undefined,
      (e: unknown) => e,
    );

    expect(err).toMatchObject({ code: 'P2003' });
    expect(JSON.stringify(err)).toContain('DoiRegistration_submission_id_fkey');
  });
});
