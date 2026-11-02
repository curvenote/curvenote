import { getPrismaClient } from '@curvenote/scms-server';
import { UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core';

export async function dbCountSites() {
  const prisma = await getPrismaClient();
  return prisma.site.count();
}

export async function dbCountSubmissionsByStatus() {
  const prisma = await getPrismaClient();

  // Count published submissions (latest version status = PUBLISHED)
  const publishedCount = await prisma.submissionVersion.count({
    where: {
      status: 'PUBLISHED',
    },
  });

  // Count unfinished submission versions (DRAFT or INCOMPLETE)
  const draftCount = await prisma.submissionVersion.count({
    where: {
      status: { in: UNFINISHED_VERSION_STATUSES },
    },
  });

  return {
    published: publishedCount,
    draft: draftCount,
  };
}

export async function dbGetPlatformAnalyticsDashboards() {
  const prisma = await getPrismaClient();
  return prisma.analyticsDashboard.findMany({
    where: {
      type: 'PLATFORM',
      enabled: true,
    },
    orderBy: {
      date_created: 'asc',
    },
  });
}
