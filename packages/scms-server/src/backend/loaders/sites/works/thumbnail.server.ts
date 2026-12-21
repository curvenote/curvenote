import type { SiteContext } from '../../../context.site.server.js';
import {
  dbGetPublishedThumbnailRow,
  type PublishedThumbnailRow,
} from '../submissions/published/resolve.server.js';
import { error401, error404, scopes } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../prisma.server.js';
import { submissionVersionForSiteWorkSelect } from '../../../prisma.selects.server.js';
import { resolveWorkVersionThumbnail } from '../../../thumbnail.server.js';
import { readSubmissionAsset } from '../../../submission-assets.server.js';
import { userHasSiteScope, userHasWorkScope } from '../../../scopes.helpers.server.js';
import { isInactiveAccount } from '../../../inactiveAccount.server.js';
import {
  SUBMISSION_PREVIEW_SCOPE,
  WORK_VERSION_PREVIEW_AUDIENCE,
  WORK_VERSION_PREVIEW_SCOPE,
} from '../../../sign.previews.server.js';

async function dbGetLatestSubmissionVersion(siteName: string, workIdOrSlug: string) {
  const prisma = await getPrismaClient();
  return prisma.submissionVersion.findFirst({
    where: {
      submission: {
        site: {
          name: siteName,
        },
      },
      OR: [
        {
          work_version: {
            work_id: workIdOrSlug,
          },
        },
        {
          submission: {
            slugs: {
              some: {
                slug: workIdOrSlug,
              },
            },
          },
        },
      ],
    },
    orderBy: {
      date_created: 'desc',
    },
    select: submissionVersionForSiteWorkSelect,
  });
}

type UnpublishedThumbnailRow = Exclude<
  Awaited<ReturnType<typeof dbGetLatestSubmissionVersion>>,
  null
>;

type ThumbnailRow = PublishedThumbnailRow | UnpublishedThumbnailRow;

/**
 * Whether the caller may see the latest, not yet published, version's thumbnail: a preview token
 * for that version's submission, or the work-version token for that version; or a signed-in
 * user who may read the work (a work role) or holds `site:submissions:read` on the
 * site (a system admin passes both helpers). Any other token or user gets what anonymous gets.
 */
function mayViewUnpublished(ctx: SiteContext, dbo: UnpublishedThumbnailRow): boolean {
  const claims = ctx.authorized.preview ? ctx.claims.preview : undefined;
  if (claims?.scope === SUBMISSION_PREVIEW_SCOPE && claims.scopeId === dbo.submission.id) {
    return true;
  }
  if (
    claims?.scope === WORK_VERSION_PREVIEW_SCOPE &&
    claims.aud === WORK_VERSION_PREVIEW_AUDIENCE &&
    claims.scopeId === dbo.work_version.id
  ) {
    return true;
  }
  // A credential belonging to an inactive account never elevates: the caller gets what
  // anonymous gets, so a pre-transition session stops reading embargoed thumbnails
  // when the account is disabled, pending or waiting for approval
  if (!ctx.user || isInactiveAccount(ctx.user)) return false;
  if (userHasWorkScope(ctx.user, scopes.work.id.read, dbo.work_version.work_id)) return true;
  return userHasSiteScope(ctx.user, scopes.site.submissions.read, ctx.site.id);
}

export default async function loadSiteWorkThumbnail(
  ctx: SiteContext,
  workIdOrSlug: string,
  query?: string,
) {
  // TODO get a specific work version when versionId is provided
  let dbo: ThumbnailRow | null = await dbGetPublishedThumbnailRow(ctx.site.id, workIdOrSlug);
  if (!dbo) {
    // there is no published version of this work: the latest version's thumbnail, only for a
    // caller who may see it (a matching preview token, or a user who may read the work or the
    // site's submissions); anyone else gets the 404 an anonymous caller gets
    if (ctx.authorized.preview || ctx.authorized.user) {
      const latest = await dbGetLatestSubmissionVersion(ctx.site.name, workIdOrSlug);
      if (latest && mayViewUnpublished(ctx, latest)) dbo = latest;
    } else {
      console.log(
        'loadWorkThumbnail - not authorized to get the thumbnail for non published work',
        ctx.authorized,
      );
    }
    if (!dbo) {
      console.warn('No work found', ctx.site.name, workIdOrSlug, { query: !!query });
      throw error404('Thumbnail - no work found');
    }
  }
  // The submission's SEO thumbnail comes first; the work version's own is the fallback. It's
  // a path under sub/<submissionId>/, read from the private copy, which always exists.
  if (dbo.submission.thumbnail) {
    try {
      return await readSubmissionAsset(ctx, dbo.submission.thumbnail);
    } catch (error) {
      console.warn('loadWorkThumbnail - SEO thumbnail unavailable, falling back', {
        thumbnail: dbo.submission.thumbnail,
        error,
      });
    }
  }
  if (!dbo.work_version.cdn || (!dbo.work_version.cdn_key && !dbo.work_version.thumbnail)) return;
  if (ctx.site.private && !ctx.privateCdnUrls().has(dbo.work_version.cdn)) {
    console.error(
      'Private site, but public work - possible db issue, not serving thumbnail',
      ctx.site.name,
      workIdOrSlug,
    );
    throw error401('Thumbnail - private, not allowed');
  }
  return resolveWorkVersionThumbnail(ctx, dbo.work_version, { query });
}
