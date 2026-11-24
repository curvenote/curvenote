/**
 * Site fixtures for the publishing flows: a submission on the seeded site `science` (workflow
 * SIMPLE) for a fresh work, with its version in a given status. The work version's content lives
 * on an external CDN, not one of the SCMS's buckets, so PUBLISH and UNPUBLISH move no files (as for
 * a registered work) and only update the submission's state; the test config has no storage.
 */
import { randomUUID } from 'node:crypto';
import { SiteRole, getLowLevelPrismaClient } from '@curvenote/scms-db';

export const SITE = 'science';
export const EXTERNAL_CDN = 'https://external-content.example.org/';

const prisma = await getLowLevelPrismaClient();

export async function createSubmission(
  ownerId: string,
  status: 'PENDING' | 'PUBLISHED',
): Promise<{ submissionId: string; submissionVersionId: string; workVersionId: string }> {
  const seeded = await prisma.submission.findFirstOrThrow({
    where: { site: { name: SITE } },
    select: { site_id: true, kind_id: true, collection_id: true },
  });
  const now = new Date().toISOString();
  const workId = randomUUID();
  const workVersionId = randomUUID();
  const submissionId = randomUUID();
  const submissionVersionId = randomUUID();
  await prisma.work.create({
    data: { id: workId, date_created: now, date_modified: now, created_by_id: ownerId },
  });
  await prisma.workVersion.create({
    data: {
      id: workVersionId,
      work_id: workId,
      date_created: now,
      date_modified: now,
      cdn: EXTERNAL_CDN,
      cdn_key: randomUUID(),
      title: 'A flows submission',
      authors: [],
      author_details: [],
      metadata: { version: 1, files: {} },
    },
  });
  await prisma.submission.create({
    data: {
      id: submissionId,
      date_created: now,
      date_modified: now,
      submitted_by_id: ownerId,
      kind_id: seeded.kind_id,
      site_id: seeded.site_id,
      collection_id: seeded.collection_id,
      work_id: workId,
      date_published: status === 'PUBLISHED' ? now : null,
    },
  });
  await prisma.submissionVersion.create({
    data: {
      id: submissionVersionId,
      date_created: now,
      date_modified: now,
      status,
      work_version_id: workVersionId,
      submitted_by_id: ownerId,
      submission_id: submissionId,
      date_published: status === 'PUBLISHED' ? now : null,
    },
  });
  return { submissionId, submissionVersionId, workVersionId };
}

export async function submissionVersionRow(id: string) {
  return prisma.submissionVersion.findUniqueOrThrow({ where: { id } });
}

/** The publishing job a transition started for a submission version. */
export async function publishingJobFor(submissionVersionId: string, jobType: string) {
  return prisma.job.findFirstOrThrow({
    where: {
      job_type: jobType,
      payload: { path: ['submission_version_id'], equals: submissionVersionId },
    },
    orderBy: { date_created: 'desc' },
  });
}

/** The user loses their role on the site (an admin removes them). */
export async function removeSiteRoles(userId: string): Promise<void> {
  await prisma.siteUser.deleteMany({ where: { user_id: userId, site: { name: SITE } } });
}

/** The user's account is disabled. */
export async function disableUser(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { disabled: true } });
}

export const SITE_ADMIN = [{ siteName: SITE, role: SiteRole.ADMIN }];
