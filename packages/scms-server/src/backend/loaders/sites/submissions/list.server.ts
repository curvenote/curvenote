import type { SiteContext } from '../../../context.site.server.js';
import { getPrismaClient } from '../../../prisma.server.js';
import {
  activitySubmissionVersionRefSelect,
  activityWorkVersionRefSelect,
  submissionVersionForListSelect,
} from '../../../prisma.selects.server.js';
import {
  coerceToObject,
  makePaginationLinks,
  resolveSiteWorkDoi,
  UNFINISHED_VERSION_STATUSES,
} from '@curvenote/scms-core/server';
import type { Prisma } from '@curvenote/scms-db';
import { formatAuthorDTO } from '../../../format.server.js';
import { findImportantVersions } from './utils.server.js';
import { formatSubmissionLinksDTO } from './get.server.js';
import { formatSubmissionKindSummaryDTO } from '../kinds/get.server.js';
import { formatTagRefDTO } from '../tags/format.server.js';
import type { ClientExtension, WorkflowTransition } from '@curvenote/scms-core';

export type DbListSubmissionsOpts = {
  /**
   * When true (e.g. /my/submissions?drafts=true), include submissions whose versions are all
   * unfinished (DRAFT or INCOMPLETE).
   * @default false
   */
  includeDraftOnlySubmissions?: boolean;
};

/** Submissions whose every version is unfinished — excluded from list queries unless opted out. */
const submissionWhereDraftOnlyExclusion: Prisma.SubmissionWhereInput = {
  NOT: {
    versions: {
      every: {
        status: { in: UNFINISHED_VERSION_STATUSES },
      },
    },
  },
};

function withHasVersions(
  where: Prisma.SubmissionWhereInput,
  opts?: Pick<DbListSubmissionsOpts, 'includeDraftOnlySubmissions'>,
): Prisma.SubmissionWhereInput {
  const applyDraftOnlyExclusion = opts?.includeDraftOnlySubmissions !== true;
  const andClauses: Prisma.SubmissionWhereInput[] = [where, { versions: { some: {} } }];
  if (applyDraftOnlyExclusion) {
    andClauses.push(submissionWhereDraftOnlyExclusion);
  }
  return { AND: andClauses };
}

export async function dbListSubmissions(
  where: Prisma.SubmissionWhereInput,
  skip?: number,
  take?: number,
  opts?: DbListSubmissionsOpts,
) {
  const prisma = await getPrismaClient();
  return prisma.submission.findMany({
    where: withHasVersions(where, opts),
    skip,
    take,
    include: {
      kind: true,
      collection: true,
      submitted_by: true,
      slugs: true,
      work: true,
      tags: {
        select: { tag: { select: { name: true, label: true } } },
        orderBy: { tag: { label: 'asc' } },
      },
      site: {
        include: {
          submissionKinds: true,
          collections: { orderBy: { date_created: 'desc' } },
          domains: true,
        },
      },
      versions: {
        select: submissionVersionForListSelect,
        orderBy: {
          date_created: 'desc',
        },
      },
      activity: {
        include: {
          activity_by: true,
          kind: true,
          submission_version: { select: activitySubmissionVersionRefSelect },
          work_version: { select: activityWorkVersionRefSelect },
        },
        orderBy: {
          date_created: 'desc',
        },
        take: 1,
      },
    },
    orderBy: [
      {
        date_published: 'desc', // Null values (never published submissions) come first, then are ordered by date_created
      },
      {
        date_created: 'desc',
      },
    ],
  });
}

async function dbCountSubmissions(
  where: Prisma.SubmissionWhereInput,
  tx?: Prisma.TransactionClient,
  opts?: Pick<DbListSubmissionsOpts, 'includeDraftOnlySubmissions'>,
) {
  const prisma = await getPrismaClient();
  return (tx ?? prisma).submission.count({
    where: withHasVersions(where, opts),
  });
}

export async function dbListSiteSubmissions(
  siteName: string,
  where: Prisma.SubmissionWhereInput = {},
  skip?: number,
  take?: number,
) {
  return dbListSubmissions({ site: { is: { name: siteName } }, ...where }, skip, take);
}

type DBO = Exclude<Awaited<ReturnType<typeof dbListSiteSubmissions>>, null>;

type SubmissionVersionDBOFragment = {
  id: string;
  date_created: string;
  status: string;
  submitted_by: {
    id: string;
    display_name: string | null;
  };
  work_version: {
    id: string;
    work_id: string;
  };
  job_id: string | null;
};

export function formatVersionSummaryDTO(ctx: SiteContext, dbo: SubmissionVersionDBOFragment) {
  return {
    id: dbo.id,
    date_created: dbo.date_created,
    status: dbo.status,
    submitted_by: {
      id: dbo.submitted_by.id,
      name: dbo.submitted_by.display_name ?? '',
    },
    work_id: dbo.work_version.work_id,
    work_version_id: dbo.work_version.id,
    job_id: dbo.job_id ?? undefined,
  };
}

export async function formatSubmissionItemDTO(
  ctx: SiteContext,
  dbo: DBO[0],
  extensions: ClientExtension[],
) {
  // TODO this should be the best version
  if (dbo.versions.length === 0) return null;

  const idx = findImportantVersions(dbo.versions);
  const dboPublished = idx.published !== undefined ? dbo.versions[idx.published] : undefined;
  const dboRetracted = idx.retracted !== undefined ? dbo.versions[idx.retracted] : undefined;
  const dboActive = dbo.versions[idx.active ?? idx.published ?? 0];

  const wv = dboActive.work_version;

  const slug = dbo.slugs.find((s) => s.primary)?.slug ?? dbo.slugs?.[0]?.slug ?? undefined;
  const links = await formatSubmissionLinksDTO(ctx, dbo, dboActive, extensions);
  return {
    id: dbo.id,
    date_created: dbo.date_created,
    date_published: dbo.date_published ?? undefined,
    kind: formatSubmissionKindSummaryDTO(dbo.kind),
    collection: { ...dbo.collection, content: coerceToObject(dbo.collection.content) },
    submitted_by: {
      id: dbo.submitted_by.id,
      name: dbo.submitted_by.display_name ?? '',
    },
    slug,
    site_name: ctx.site.name,
    title: wv.title,
    authors: wv.authors.map((a) => formatAuthorDTO(a)),
    description: wv.description ?? undefined,
    date: wv.date ?? undefined,
    doi: resolveSiteWorkDoi({ submission: dbo.doi, workVersion: wv.doi, work: dbo.work?.doi }),
    status: dboActive.status,
    transition:
      dboActive.transition == null ? undefined : (dboActive.transition as WorkflowTransition),
    version_id: dboActive.id,
    job_id: dboActive.job_id ?? undefined,
    active_version: formatVersionSummaryDTO(ctx, dboActive),
    published_version: dboPublished ? formatVersionSummaryDTO(ctx, dboPublished) : undefined,
    retracted_version: dboRetracted ? formatVersionSummaryDTO(ctx, dboRetracted) : undefined,
    num_versions: dbo.versions.length,
    submission_tags: dbo.tags.map((join) => formatTagRefDTO(join.tag)),
    last_activity: {
      date: dbo.activity[0]?.date_created,
      by: {
        id: dbo.activity[0]?.activity_by.id,
        name: dbo.activity[0]?.activity_by.display_name ?? '',
      },
    },
    links,
  };
}

async function formatSubmissionListingDTO(
  ctx: SiteContext,
  dbo: DBO,
  extensions: ClientExtension[],
  opts?: { page?: number; limit?: number },
  total?: number,
) {
  const items = (
    await Promise.all(
      dbo.map(async (s) => {
        return formatSubmissionItemDTO(ctx, s, extensions);
      }),
    )
  ).filter((s) => s != null);

  const links = makePaginationLinks(
    {
      self: ctx.request.url,
      site: ctx.asApiUrl(`/sites/${ctx.site.name}`),
    },
    total ?? items.length,
    opts ?? {},
  );

  return { items, total: total ?? items.length, links };
}

export type ListSiteSubmissionsOpts = {
  /** When false, skips COUNT(*) — use for paginated UI that infers hasMore from page size. Default: true only when not paginating. */
  includeTotalCount?: boolean;
};

export default async function (
  ctx: SiteContext,
  extensions: ClientExtension[],
  where?: Prisma.SubmissionWhereInput,
  skip?: number,
  take?: number,
  listOpts?: ListSiteSubmissionsOpts,
) {
  const normalizedWhere = {
    site: { is: { name: ctx.site.name } },
    ...(where ?? {}),
  };
  const paginationOpts =
    take === undefined && skip === undefined
      ? undefined
      : {
          limit: take,
          page: take ? Math.floor((skip ?? 0) / take) : undefined,
        };

  const includeTotalCount =
    listOpts?.includeTotalCount ?? (take === undefined && skip === undefined);

  const [items, total] = await Promise.all([
    dbListSubmissions(normalizedWhere, skip, take),
    includeTotalCount ? dbCountSubmissions(normalizedWhere) : Promise.resolve(undefined),
  ]);
  return formatSubmissionListingDTO(ctx, items, extensions, paginationOpts, total);
}
