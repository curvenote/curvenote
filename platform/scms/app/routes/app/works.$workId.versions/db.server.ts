import { getPrismaClient } from '@curvenote/scms-server';
import {
  type WorkVersionTimelineEntry,
  type Workflow,
  workVersionNumberAtNewestFirstIndex,
  siteLogosFromMetadata,
  UNFINISHED_VERSION_STATUSES,
} from '@curvenote/scms-core';
import { dbGetCheckServiceRunsByWorkVersionIds } from '../works.$workId/db.server.js';

function mapSubmissionVersions(
  submissionVersions: Array<{
    id: string;
    status: string;
    tags: string[];
    date_published: string | null;
    submission: {
      id: string;
      site: { name: string; title: string | null; metadata: unknown };
      collection: { workflow: string };
    };
  }>,
  workflows: Record<string, Workflow>,
): WorkVersionTimelineEntry['submissionVersions'] {
  return submissionVersions
    .map((sv) => {
      const workflow = workflows[sv.submission.collection.workflow] ?? workflows.SIMPLE;
      const state = workflow?.states[sv.status];
      const site = sv.submission.site;

      return {
        id: sv.id,
        submissionId: sv.submission.id,
        status: sv.status,
        statusLabel: state?.label ?? sv.status,
        date_published: sv.date_published ?? undefined,
        tag: sv.tags[0],
        statusTags: state?.tags,
        site: {
          name: site.name,
          title: site.title ?? undefined,
          ...siteLogosFromMetadata(site.metadata),
        },
      };
    })
    .sort((a, b) => a.site.name.localeCompare(b.site.name));
}

function latestCheckRunsByKind(
  runs: Awaited<ReturnType<typeof dbGetCheckServiceRunsByWorkVersionIds>>[string] = [],
): WorkVersionTimelineEntry['checkRuns'] {
  const seenKinds = new Set<string>();
  return runs
    .filter((run) => {
      if (seenKinds.has(run.kind)) return false;
      seenKinds.add(run.kind);
      return true;
    })
    .map((run) => ({
      id: run.id,
      work_version_id: run.work_version_id,
      kind: run.kind,
      date_created: run.date_created,
      date_modified: run.date_modified,
      data: run.data,
    }));
}

/**
 * All work versions for the version-timeline hover card (newest first).
 */
export async function dbLoadWorkVersionsTimeline(
  workId: string,
  workflows: Record<string, Workflow>,
  options: { excludeCheckKinds?: string[] } = {},
): Promise<WorkVersionTimelineEntry[]> {
  const prisma = await getPrismaClient();

  const rows = await prisma.workVersion.findMany({
    where: { work_id: workId },
    orderBy: { date_created: 'desc' },
    select: {
      id: true,
      date_created: true,
      date_modified: true,
      draft: true,
      submissionVersions: {
        where: { status: { notIn: UNFINISHED_VERSION_STATUSES } },
        select: {
          id: true,
          status: true,
          tags: true,
          date_published: true,
          submission: {
            select: {
              id: true,
              site: {
                select: {
                  name: true,
                  title: true,
                  metadata: true,
                },
              },
              collection: {
                select: {
                  workflow: true,
                },
              },
            },
          },
        },
      },
    },
  });
  const workVersionIds = rows.map((row) => row.id);
  const runsByVersionId = await dbGetCheckServiceRunsByWorkVersionIds(workVersionIds, {
    excludeKinds: options.excludeCheckKinds,
  });

  return rows.map((row, index) => ({
    id: row.id,
    date_created: row.date_created,
    date_modified: row.date_modified,
    draft: row.draft,
    versionNumber: workVersionNumberAtNewestFirstIndex(index, rows.length),
    submissionVersions: mapSubmissionVersions(row.submissionVersions, workflows),
    checkRuns: latestCheckRunsByKind(runsByVersionId[row.id]),
  }));
}
