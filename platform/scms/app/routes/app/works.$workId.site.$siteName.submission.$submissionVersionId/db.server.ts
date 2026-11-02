import {
  getPrismaClient,
  siteWorkWorkVersionWithWorkSelect,
  cdnWorkVersionSelect,
} from '@curvenote/scms-server';
import { ActivityType } from '@curvenote/scms-db';
import { UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core';

export async function getSubmissionVersionsForWorkAndSite(workId: string, siteName: string) {
  const prisma = await getPrismaClient();
  return prisma.submissionVersion.findMany({
    where: {
      work_version: {
        work_id: workId,
      },
      submission: {
        site: {
          name: siteName,
        },
      },
      // Never show draft submission versions.
      status: {
        notIn: UNFINISHED_VERSION_STATUSES,
      },
    },
    include: {
      work_version: { select: { ...cdnWorkVersionSelect, doi: true } },
      submission: {
        include: {
          site: true,
          collection: true,
          submitted_by: true,
        },
      },
    },
    orderBy: { date_created: 'desc' },
  });
}

export async function getSubmissionForWorkAndSite(workId: string, siteName: string) {
  const prisma = await getPrismaClient();

  return prisma.submission.findFirst({
    where: {
      site: {
        name: siteName,
      },
      versions: {
        some: {
          work_version: {
            work_id: workId,
          },
          status: {
            notIn: UNFINISHED_VERSION_STATUSES,
          },
        },
      },
    },
    include: {
      site: true,
      collection: true,
      submitted_by: true,
      kind: true,
      slugs: true,
    },
  });
}

export async function getSubmissionVersion(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  return prisma.submissionVersion.findUnique({
    where: {
      id: submissionVersionId,
    },
    include: {
      work_version: {
        select: siteWorkWorkVersionWithWorkSelect,
      },
      submission: {
        include: {
          site: true,
          collection: true,
          submitted_by: true,
          kind: true,
        },
      },
    },
  });
}

export async function getSubmissionActivities(submissionId: string) {
  const prisma = await getPrismaClient();
  return prisma.activity.findMany({
    where: {
      submission_id: submissionId,
      activity_type: {
        in: [
          ActivityType.NEW_SUBMISSION,
          ActivityType.SUBMISSION_VERSION_ADDED,
          ActivityType.SUBMISSION_VERSION_STATUS_CHANGE,
        ],
      },
    },
    select: {
      id: true,
      date_created: true,
      date_modified: true,
      activity_type: true,
      status: true,
      submission_version_id: true,
      work_version_id: true,
      activity_by: { select: { display_name: true } },
      data: true,
    },
    orderBy: { date_created: 'desc' },
  });
}
