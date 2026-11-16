import { getPrismaClient } from '@curvenote/scms-server';
import { UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core';

/**
 * What the submission's menu shows about it: its latest finished version's title, authors and
 * thumbnail, its status, kind and collection, and the SEO thumbnail when there is one.
 * Kept small: it loads on every page under the submission.
 */
export async function dbGetSubmissionMenuHeader(siteId: string, submissionId: string) {
  const prisma = await getPrismaClient();
  return prisma.submission.findFirst({
    where: { id: submissionId, site_id: siteId },
    select: {
      id: true,
      thumbnail: true,
      kind: { select: { name: true } },
      collection: { select: { name: true, content: true } },
      versions: {
        where: { status: { notIn: UNFINISHED_VERSION_STATUSES } },
        orderBy: { date_created: 'desc' },
        take: 1,
        select: {
          id: true,
          status: true,
          date_created: true,
          work_version: {
            select: {
              id: true,
              work_id: true,
              title: true,
              authors: true,
              cdn: true,
              cdn_key: true,
              thumbnail: true,
            },
          },
        },
      },
      _count: {
        select: { versions: { where: { status: { notIn: UNFINISHED_VERSION_STATUSES } } } },
      },
    },
  });
}

export type SubmissionMenuHeaderRow = NonNullable<
  Awaited<ReturnType<typeof dbGetSubmissionMenuHeader>>
>;
