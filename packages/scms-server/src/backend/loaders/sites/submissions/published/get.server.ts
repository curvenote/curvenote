import type { SiteContext } from '../../../../context.site.server.js';
import type { HostSpec, SiteWorkDTO, SiteWorkVersionDTO, TagRefDTO } from '@curvenote/common';
import { formatDate, concatSiteWorkTags, pickVersionTag } from '@curvenote/common';
import { resolveSiteWorkDoi } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { Prisma } from '@curvenote/scms-db';
import type {
  siteWorkDtoSelect,
  submissionVersionForSiteWorkSelect,
} from '../../../../prisma.selects.server.js';
import { signPrivateUrls } from '../../../../sign.private.server.js';
import { submissionAssetUrl } from '../../../../submission-assets.server.js';
import { formatCollectionSummaryDTO } from '../../get.server.js';
import { formatSubmissionKindSummaryDTO } from '../../kinds/get.server.js';
import { createArticleUrl } from '../../../../domains.server.js';
import { fetchWorkVersionSubjects } from '../../../../work-version-subject.server.js';
import { formatTagRefDTO } from '../../tags/format.server.js';
import { dbGetPublishedSiteWorkDto, dbGetPublishedSiteWorkWithTagsDto } from './resolve.server.js';
import type { PublishedSiteWorkWithTagsRow } from './select.server.js';

/** @deprecated Prefer `dbGetPublishedSiteWorkDto(siteId, …)` — kept for callers expecting the old name. */
export async function dbGetLatestPublishedSubmissionVersion(siteId: string, workIdOrSlug: string) {
  return dbGetPublishedSiteWorkDto(siteId, workIdOrSlug);
}

export type DBO = Prisma.SubmissionVersionGetPayload<{
  select: typeof submissionVersionForSiteWorkSelect;
}>;

/**
 * The minimal input `formatSiteWorkDTO` actually reads. Derived from the narrow
 * `siteWorkDtoSelect`; the broader `DBO` (and any other site-work payload) is a
 * structural superset, so existing callers that pass a wider row still satisfy
 * this type.
 */
export type SiteWorkDtoInput = Prisma.SubmissionVersionGetPayload<{
  select: typeof siteWorkDtoSelect;
}>;

type ModifiedSiteWorkLinksDTO = Omit<SiteWorkDTO['links'], 'thumbnail' | 'social' | 'config'> & {
  thumbnail?: string;
  /** The submission's SEO banner, when a site admin set one. */
  banner?: string;
  social?: string;
  config?: string;
  html?: string;
};

export type ModifiedSiteWorkDTO = Omit<SiteWorkDTO, 'links' | 'cdn' | 'cdn_key'> & {
  links: ModifiedSiteWorkLinksDTO;
  cdn?: string;
  cdn_key?: string;
};

export type PublishedSiteWorkDTO = ModifiedSiteWorkDTO & { versions: SiteWorkVersionDTO[] };

export type PublishedSiteWorkWithTagsDTO = PublishedSiteWorkDTO & {
  submission_tags: TagRefDTO[];
};

/**
 * All *published* submission versions for a submission, newest first. Used to build the
 * `versions` summary array so clients can render version navigation without a second
 * request to `links.versions`.
 */
export async function dbGetPublishedVersionsForSubmission(siteId: string, submissionId: string) {
  const prisma = await getPrismaClient();
  return prisma.submissionVersion.findMany({
    where: {
      status: 'PUBLISHED',
      submission_id: submissionId,
      submission: { site_id: siteId },
    },
    orderBy: { date_created: 'desc' },
    select: {
      id: true,
      tags: true,
      date_published: true,
      date_modified: true,
    },
  });
}

type PublishedVersionsDBO = Awaited<ReturnType<typeof dbGetPublishedVersionsForSubmission>>;

export function formatSiteWorkVersions(rows: PublishedVersionsDBO): SiteWorkVersionDTO[] {
  return rows.map((row) => ({
    submission_version_id: row.id,
    version: pickVersionTag(row.tags) ?? undefined,
    date: row.date_published ?? formatDate(row.date_modified),
    tags: [...row.tags],
  }));
}

export async function formatPublishedSiteWorkWithVersions(
  ctx: SiteContext,
  dbo: SiteWorkDtoInput,
): Promise<PublishedSiteWorkDTO> {
  const subjects = await fetchWorkVersionSubjects([dbo.work_version.id]);
  const siteWork = formatSiteWorkDTO(ctx, dbo, {
    subject: subjects.get(dbo.work_version.id),
  });
  const versionRows = await dbGetPublishedVersionsForSubmission(
    ctx.site.id,
    siteWork.submission_id,
  );
  return { ...siteWork, versions: formatSiteWorkVersions(versionRows) };
}
export function formatSiteWorkDTO(
  ctx: SiteContext,
  dbo: SiteWorkDtoInput,
  opts?: { subject?: string },
): ModifiedSiteWorkDTO {
  const { cdn_key, cdn, title, description, canonical, authors, date_created } = dbo.work_version;
  const tags = concatSiteWorkTags(dbo.tags ?? [], dbo.work_version.tags ?? []);
  const submission_version_id = dbo.id;
  const version_id = dbo.work_version.id;
  const work_id = dbo.work_version.work_id;
  const doi = resolveSiteWorkDoi({
    submission: dbo.submission.doi,
    workVersion: dbo.work_version.doi,
    work: dbo.submission.work?.doi,
  });
  const slug = dbo.submission.slugs.reduce(
    (primarySlug, next) => (primarySlug ? primarySlug : next.primary ? next.slug : undefined),
    undefined as string | undefined,
  );

  let thumbnail: string | undefined;
  let social: string | undefined;
  let config: string | undefined;
  let host: HostSpec | undefined;
  if (cdn_key && cdn) {
    const {
      host: hostSpec,
      thumbnail: thumbnailUrl,
      social: socialUrl,
      config: configUrl,
    } = signPrivateUrls(
      ctx,
      { cdn, key: cdn_key },
      ctx.asApiUrl(`/sites/${ctx.site.name}/works/${work_id}/versions/${version_id}/thumbnail`),
      ctx.asApiUrl(`/sites/${ctx.site.name}/works/${work_id}/versions/${version_id}/social`),
    );
    host = hostSpec;
    thumbnail = thumbnailUrl;
    social = socialUrl;
    config = configUrl;
  }

  // The submission's own thumbnail and banner (paths under sub/<submissionId>/) come first:
  // the public CDN for a published version, the signed private CDN for any other.
  const assetUrl = (path: string | null) =>
    path
      ? submissionAssetUrl(ctx, dbo.submission.id, path, { published: dbo.status === 'PUBLISHED' })
      : undefined;

  // Get primary domain for HTML link
  const htmlUrl = createArticleUrl(ctx.site, work_id);

  return {
    id: work_id,
    version_id,
    submission_version_id,
    cdn: cdn ?? undefined,
    cdn_key: cdn_key ?? undefined,
    slug,
    doi: doi ?? undefined,
    key: dbo.submission.work?.key ?? undefined,
    cdn_query: host?.query,
    title: title ?? '',
    // SEO set on the submission comes first; the work's own is the fallback.
    description: dbo.submission.description || description || undefined,
    subject: opts?.subject,
    authors: authors.map((a) => ({ name: a })),
    canonical: canonical ? true : false,
    tags,
    date_created: formatDate(date_created),
    date: dbo.submission.date_published ?? undefined,
    date_published: dbo.submission.date_published ?? undefined,
    kind: formatSubmissionKindSummaryDTO(dbo.submission.kind),
    collection:
      dbo.submission.collection != null
        ? formatCollectionSummaryDTO(dbo.submission.collection)
        : undefined,
    submission_id: dbo.submission.id,
    links: {
      // TODO canonical access should work if PUBLISHED - this endpoint simply doesn't exist yet
      self: ctx.asApiUrl(`/sites/${ctx.site.name}/works/${work_id}/versions/${version_id}`),
      site: ctx.asApiUrl(`/sites/${ctx.site.name}`),
      work: ctx.asApiUrl(`/works/${work_id}`),
      submission: ctx.asApiUrl(`/sites/${ctx.site.name}/submissions/${dbo.submission.id}`),
      versions: ctx.asApiUrl(`/sites/${ctx.site.name}/submissions/${dbo.submission.id}/versions`),
      html: htmlUrl,
      thumbnail: assetUrl(dbo.submission.thumbnail) ?? thumbnail,
      banner: assetUrl(dbo.submission.banner),
      social,
      config,
      doi: doi ? `https://doi.org/${doi}` : undefined,
    },
  };
}

/** Editorial tags of the submission behind a published site work. */
export function formatPublishedSubmissionTags(row: PublishedSiteWorkWithTagsRow): TagRefDTO[] {
  return row.submission.tags.map((join) => formatTagRefDTO(join.tag));
}

export default async function (
  ctx: SiteContext,
  workIdOrSlug: string,
): Promise<PublishedSiteWorkWithTagsDTO | null> {
  const dbo = await dbGetPublishedSiteWorkWithTagsDto(ctx.site.id, workIdOrSlug);
  if (!dbo) return null;
  const siteWork = await formatPublishedSiteWorkWithVersions(ctx, dbo);
  return { ...siteWork, submission_tags: formatPublishedSubmissionTags(dbo) };
}
