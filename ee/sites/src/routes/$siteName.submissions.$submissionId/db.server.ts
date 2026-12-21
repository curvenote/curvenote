import type { SiteContext } from '@curvenote/scms-server';
import {
  activitySubmissionVersionRefSelect,
  activityWorkVersionRefSelect,
  getPrismaClient,
  siteWorkWorkVersionWithWorkSelect,
} from '@curvenote/scms-server';
import { dbGetSiteKinds } from '../../backend/kinds.db.server.js';
import { JobStatus, type Prisma } from '@curvenote/scms-db';
import { KnownJobTypes, UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core';
import type {
  MagicLinkWithAccessCount,
  SiteAppData,
  SiteWithAppData,
  SubmissionDetailSlugRow,
} from './types.js';
import type { TimelineCheckServiceRunRow } from '@curvenote/scms-core';

/**
 * The details page never shows DRAFT or INCOMPLETE versions, nor their activity, as in My Works.
 * The CLI's `--draft` makes INCOMPLETE versions, and some submissions have hundreds of them.
 */
const visibleVersionStatus = { notIn: UNFINISHED_VERSION_STATUSES };

const submissionDetailVersionSelect = {
  id: true,
  status: true,
  tags: true,
  date_created: true,
  date_published: true,
  job_id: true,
  transition: true,
  submitted_by: { select: { id: true, display_name: true } },
  work_version: { select: siteWorkWorkVersionWithWorkSelect },
} satisfies Prisma.SubmissionVersionSelect;

export type SubmissionDetailRow = {
  id: string;
  date_created: string;
  date_published: string | null;
  doi: string | null;
  submitted_by: { id: string; display_name: string | null };
  kind: { id: string; name: string; content: Prisma.JsonValue; doi_content_type: string | null };
  site: { doiConfig: { status: string } | null };
  collection: {
    id: string;
    name: string;
    content: Prisma.JsonValue;
    workflow: string;
  };
  work: { doi: string | null; key: string | null } | null;
  slugs: { slug: string; primary: boolean }[];
  tags: { tag: { id: string; name: string; label: string } }[];
  versions: {
    id: string;
    status: string;
    tags: string[];
    date_created: string;
    date_published: string | null;
    job_id: string | null;
    transition: Prisma.JsonValue;
    submitted_by: { id: string; display_name: string | null };
    work_version: {
      id: string;
      work_id: string;
      cdn: string | null;
      cdn_key: string | null;
      thumbnail: string | null;
      title: string;
      description: string | null;
      authors: string[];
      doi: string | null;
      work: { id: string; doi: string | null; key: string | null } | null;
    };
  }[];
  activity: {
    id: string;
    date_created: string;
    activity_type: string;
    status: string | null;
    date_published: string | null;
    data: Prisma.JsonValue;
    activity_by: { id: string; display_name: string | null };
    kind: { name: string } | null;
    submission_version: { id: string; date_created: string } | null;
    work_version: { id: string; date_created: string } | null;
  }[];
};

export type SubmissionEditorCollectionRow = {
  id: string;
  name: string;
  content: Prisma.JsonValue;
  kindsInCollection: {
    kind: {
      id: string;
      name: string;
      content: Prisma.JsonValue;
      default: boolean;
    };
  }[];
};

/**
 * Whether the submission is on the site. Every action of this page takes the submission id from
 * the URL, so it can name another site's submission: that is not found (404), as for the site's
 * other actions.
 */
export async function dbSubmissionIsOnSite(siteId: string, submissionId: string): Promise<boolean> {
  const prisma = await getPrismaClient();
  const submission = await prisma.submission.findFirst({
    where: { id: submissionId, site_id: siteId },
    select: { id: true },
  });
  return !!submission;
}

export async function dbListSiteKinds(siteId: string) {
  const prisma = await getPrismaClient();
  return dbGetSiteKinds(prisma, siteId);
}

export async function dbLoadSubmissionDetail(
  ctx: SiteContext,
  submissionId: string,
): Promise<{
  submission: SubmissionDetailRow;
  collections: SubmissionEditorCollectionRow[];
} | null> {
  const prisma = await getPrismaClient();
  const [submission, collections] = await Promise.all([
    prisma.submission.findFirst({
      where: { id: submissionId, site_id: ctx.site.id },
      select: {
        id: true,
        date_created: true,
        date_published: true,
        doi: true,
        submitted_by: { select: { id: true, display_name: true } },
        kind: { select: { id: true, name: true, content: true, doi_content_type: true } },
        site: { select: { doiConfig: { select: { status: true } } } },
        collection: {
          select: { id: true, name: true, content: true, workflow: true },
        },
        work: { select: { doi: true, key: true } },
        slugs: { select: { slug: true, primary: true } },
        tags: {
          select: { tag: { select: { id: true, name: true, label: true } } },
          orderBy: { tag: { label: 'asc' } },
        },
        versions: {
          where: { status: visibleVersionStatus },
          select: submissionDetailVersionSelect,
          orderBy: { date_created: 'desc' },
        },
        activity: {
          where: {
            OR: [
              { submission_version_id: null },
              { submission_version: { status: visibleVersionStatus } },
            ],
          },
          select: {
            id: true,
            date_created: true,
            activity_type: true,
            status: true,
            date_published: true,
            data: true,
            activity_by: { select: { id: true, display_name: true } },
            kind: { select: { name: true } },
            submission_version: { select: activitySubmissionVersionRefSelect },
            work_version: { select: activityWorkVersionRefSelect },
          },
          orderBy: { date_created: 'desc' },
        },
      },
    }),
    prisma.collection.findMany({
      where: { site_id: ctx.site.id },
      select: {
        id: true,
        name: true,
        content: true,
        kindsInCollection: {
          select: {
            kind: { select: { id: true, name: true, content: true, default: true } },
          },
        },
      },
      orderBy: { date_created: 'desc' },
    }),
  ]);

  // A submission with no versions left to show is treated as not found.
  if (!submission || submission.versions.length === 0) {
    return null;
  }

  return { submission, collections };
}

/**
 * Check service runs grouped by work_version_id for submission detail timeline display. Runs of
 * `excludeKinds` (check services the user may not see) are left out.
 */
export async function dbGetSubmissionCheckServiceRunsByWorkVersionIds(
  workVersionIds: string[],
  options: { excludeKinds?: string[] } = {},
): Promise<Record<string, TimelineCheckServiceRunRow[]>> {
  if (workVersionIds.length === 0) return {};
  const excludeKinds = options.excludeKinds ?? [];
  const prisma = await getPrismaClient();
  const rows = await prisma.checkServiceRun.findMany({
    where: {
      work_version_id: { in: workVersionIds },
      ...(excludeKinds.length > 0 ? { kind: { notIn: excludeKinds } } : {}),
    },
    orderBy: { date_created: 'desc' },
    select: {
      id: true,
      kind: true,
      date_created: true,
      date_modified: true,
      data: true,
      work_version_id: true,
      created_by_id: true,
    },
  });
  const map: Record<string, TimelineCheckServiceRunRow[]> = {};
  for (const row of rows) {
    const list = map[row.work_version_id] ?? [];
    list.push({
      id: row.id,
      work_version_id: row.work_version_id,
      kind: row.kind,
      date_created: row.date_created,
      date_modified: row.date_modified,
      data: row.data,
      created_by_id: row.created_by_id,
    });
    map[row.work_version_id] = list;
  }
  return map;
}

export async function dbListSubmissionSlugRows(
  submissionId: string,
): Promise<SubmissionDetailSlugRow[]> {
  const prisma = await getPrismaClient();
  return prisma.slug.findMany({
    where: { submission_id: submissionId },
    select: {
      id: true,
      slug: true,
      primary: true,
      date_created: true,
      date_modified: true,
    },
    orderBy: [{ date_created: 'desc' }],
  });
}

export async function dbGetSiteAppData(siteName: string): Promise<SiteWithAppData | null> {
  const prisma = await getPrismaClient();
  const site = await prisma.site.findUnique({
    where: { name: siteName },
    select: {
      id: true,
      name: true,
      title: true,
      description: true,
      private: true,
      restricted: true,
      data: true,
    },
  });

  if (!site) {
    return null;
  }

  return {
    ...site,
    data: (site.data as SiteAppData) ?? null,
  };
}

/**
 * True when a running publish/unpublish job targets one of the submission's versions.
 */
export async function dbShouldPollSubmissionVersions(
  siteId: string,
  submissionVersionIds: string[],
  jobTypes: string[] = [KnownJobTypes.PUBLISH, KnownJobTypes.UNPUBLISH],
  statuses: JobStatus[] = [JobStatus.RUNNING],
): Promise<boolean> {
  if (submissionVersionIds.length === 0) {
    return false;
  }

  const prisma = await getPrismaClient();
  const jobs = await prisma.job.findMany({
    where: {
      job_type: { in: jobTypes },
      status: { in: statuses },
      payload: { path: ['site_id'], equals: siteId },
    },
    select: { payload: true },
  });

  const versionIdSet = new Set(submissionVersionIds);
  return jobs.some((job) => {
    const payload = job.payload as { submission_version_id?: string };
    return payload.submission_version_id != null && versionIdSet.has(payload.submission_version_id);
  });
}

/** The site's magic links for one of its submissions: made on this site, naming this submission. */
export async function dbListMagicLinksForSubmission(
  siteName: string,
  submissionId: string,
): Promise<MagicLinkWithAccessCount[]> {
  const prisma = await getPrismaClient();
  const links = await prisma.magicLink.findMany({
    where: {
      AND: [
        { data: { path: ['submissionId'], equals: submissionId } },
        { data: { path: ['siteName'], equals: siteName } },
      ],
    },
    orderBy: { date_created: 'desc' },
    select: {
      id: true,
      date_created: true,
      date_modified: true,
      created_by_id: true,
      type: true,
      data: true,
      expiry: true,
      revoked: true,
      access_limit: true,
    },
  });

  if (links.length === 0) {
    return [];
  }

  const accessCounts = await prisma.magicLinkAccess.groupBy({
    by: ['magic_link_id'],
    where: {
      magic_link_id: { in: links.map((l) => l.id) },
      success: true,
    },
    _count: { _all: true },
  });
  const countByLinkId = new Map(accessCounts.map((row) => [row.magic_link_id, row._count._all]));

  return links.map((link) => ({
    ...link,
    access_count: countByLinkId.get(link.id) ?? 0,
  }));
}
