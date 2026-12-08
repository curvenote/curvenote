import { data } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { formatDate, UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core';
import {
  getPrismaClient,
  isSubmissionAssetPath,
  privateSubmissionAssetUrl,
  removeSubmissionAsset,
  resolveWorkVersionCdnMedia,
  storeSubmissionAsset,
  submissionAssetExists,
  withValidFormData,
  type SiteContext,
} from '@curvenote/scms-server';
import {
  manifestBanner,
  SEO_DESCRIPTION_MAX,
  SEO_FIELDS,
  SEO_UPLOAD_CONFIGS,
  seoImageName,
  submittedVersion,
  type SeoField,
} from './seo.js';

export async function dbSubmissionInSite(siteId: string, submissionId: string) {
  const prisma = await getPrismaClient();
  const row = await prisma.submission.findFirst({
    where: { id: submissionId, site_id: siteId },
    select: { id: true },
  });
  return row !== null;
}

/** The submission's SEO, and the finished versions to find what was submitted in. */
export async function dbGetSubmissionSeo(siteId: string, submissionId: string) {
  const prisma = await getPrismaClient();
  return prisma.submission.findFirst({
    where: { id: submissionId, site_id: siteId },
    select: {
      id: true,
      description: true,
      thumbnail: true,
      banner: true,
      slugs: { where: { primary: true }, select: { slug: true }, take: 1 },
      versions: {
        where: { status: { notIn: UNFINISHED_VERSION_STATUSES } },
        orderBy: { date_created: 'desc' },
        select: {
          id: true,
          status: true,
          date_created: true,
          work_version: {
            select: {
              id: true,
              work_id: true,
              title: true,
              description: true,
              authors: true,
              cdn: true,
              cdn_key: true,
              thumbnail: true,
            },
          },
        },
      },
    },
  });
}

/**
 * Set (or, with null, reset to what was submitted) one SEO field of a submission. Gives back
 * the value it replaced, or false when the submission isn't in the site.
 */
export async function dbUpdateSubmissionSeo(
  siteId: string,
  submissionId: string,
  field: SeoField,
  value: string | null,
) {
  const prisma = await getPrismaClient();
  return prisma.$transaction(async (tx) => {
    const before = await tx.submission.findFirst({
      where: { id: submissionId, site_id: siteId },
      select: { description: true, thumbnail: true, banner: true },
    });
    if (!before) return false as const;
    await tx.submission.update({
      where: { id: submissionId },
      data: { [field]: value, date_modified: new Date().toISOString() },
    });
    return { previous: before[field] };
  });
}

export type SeoValues = { description?: string; thumbnail?: string; banner?: string };

export type SubmissionSeoPage = {
  submissionId: string;
  title: string;
  authors: string[];
  /** What readers get now: the SEO set here, or else what was submitted. */
  seo: { description: string | null; thumbnail: string | null; banner: string | null };
  /** What the work brought with it, which Reset goes back to. */
  submitted: SeoValues & { version: string; date: string };
  /** The public article, for the search result preview. */
  url: string | undefined;
};

/**
 * Everything the SEO page shows: the submission's own SEO and what its submitted version
 * (the latest published one, or else the latest) has: description, thumbnail and banner.
 */
export async function loadSubmissionSeo(
  ctx: SiteContext,
  submissionId: string,
): Promise<SubmissionSeoPage | null> {
  const row = await dbGetSubmissionSeo(ctx.site.id, submissionId);
  if (!row) return null;
  const version = submittedVersion(row.versions);
  const wv = version?.work_version;
  const media = wv
    ? await resolveWorkVersionCdnMedia(ctx, ctx.site.name, wv)
    : { mediaThumbnailUrl: undefined, cdnConfig: null };
  // The thumbnail and banner are paths under sub/<submissionId>/; the page shows the private copy.
  const [thumbnail, banner] = await Promise.all(
    [row.thumbnail, row.banner].map((path) =>
      path ? privateSubmissionAssetUrl(ctx, row.id, path) : undefined,
    ),
  );
  const slug = row.slugs[0]?.slug;
  const html = ctx.siteDTO.links?.html?.replace(/\/+$/, '');
  return {
    submissionId: row.id,
    title: wv?.title || 'Untitled submission',
    authors: wv?.authors ?? [],
    seo: {
      description: row.description,
      thumbnail: thumbnail ?? null,
      banner: banner ?? null,
    },
    submitted: {
      version: version ? `${row.versions.length - row.versions.indexOf(version)}` : '',
      date: version ? formatDate(version.date_created) : '',
      description: wv?.description || undefined,
      thumbnail: media.mediaThumbnailUrl,
      banner: manifestBanner(media.cdnConfig),
    },
    url: html ? `${html}/${slug ?? (wv ? `articles/${wv.work_id}` : '')}` : undefined,
  };
}

const UpdateSeoSchema = zfd.formData({
  field: zfd.text(z.enum(SEO_FIELDS)),
  // Empty resets the field to what was submitted.
  value: zfd.text(z.string().trim().max(2048).optional()),
});

/** The SEO page's form: set one field, or reset it with an empty value. */
export async function actionUpdateSubmissionSeo(
  ctx: SiteContext,
  submissionId: string,
  formData: FormData,
) {
  return withValidFormData(
    UpdateSeoSchema,
    formData,
    async ({ field, value }) => {
      const next = value ? value.replace(/\s*[\r\n]+\s*/g, ' ') : null;
      if (field === 'description' && next && next.length > SEO_DESCRIPTION_MAX) {
        return data(
          {
            error: {
              type: 'general',
              message: `The description can be up to ${SEO_DESCRIPTION_MAX} characters.`,
            },
          },
          { status: 400 },
        );
      }
      // An image is one this submission already has: a path under sub/<submissionId>/.
      if (
        field !== 'description' &&
        next &&
        !(isSubmissionAssetPath(next, submissionId) && (await submissionAssetExists(ctx, next)))
      ) {
        return data(
          { error: { type: 'general', message: 'Upload the image here first.' } },
          { status: 400 },
        );
      }
      const updated = await dbUpdateSubmissionSeo(ctx.site.id, submissionId, field, next);
      if (!updated) {
        return data(
          { error: { type: 'general', message: 'Submission not found' } },
          { status: 404 },
        );
      }
      // The image it replaced (or reset) goes from both buckets.
      if (field !== 'description' && updated.previous && updated.previous !== next) {
        try {
          await removeSubmissionAsset(ctx, submissionId, updated.previous);
        } catch (error) {
          console.warn('[seo] could not remove the previous image', {
            path: updated.previous,
            error,
          });
        }
      }
      return { ok: true as const, field, reset: next === null };
    },
    { errorFields: { type: 'general' } },
  );
}

const CompleteImageSchema = zfd.formData({
  // The one image staged for this slot.
  completedFiles: zfd.json(
    z
      .array(
        z.object({
          md5: z.string().regex(/^[a-f0-9]{32}$/i),
          content_type: z.string(),
          size: z.number().int().nonnegative(),
        }),
      )
      .length(1),
  ),
});

/**
 * The upload's last step: the image the user staged becomes one of the submission's assets,
 * at a path the server picks (`sub/<submissionId>/<md5>/<field>.<ext>`). Gives back the path,
 * for `seo.update` to save, and the private copy's address, for the editor to show.
 */
export async function actionCompleteSeoImageUpload(
  ctx: SiteContext,
  submissionId: string,
  field: 'thumbnail' | 'banner',
  formData: FormData,
) {
  const config = SEO_UPLOAD_CONFIGS[field];
  return withValidFormData(
    CompleteImageSchema,
    formData,
    async ({ completedFiles: [image] }) => {
      const name = seoImageName(field, image.content_type);
      if (!name || !config.mimeTypes?.includes(image.content_type)) {
        return data({ error: { type: 'general', message: 'Invalid file type' } }, { status: 400 });
      }
      if (config.maxSize && image.size > config.maxSize) {
        return data(
          { error: { type: 'general', message: 'File size too large' } },
          { status: 400 },
        );
      }
      try {
        const path = await storeSubmissionAsset(ctx, submissionId, { ...image, name });
        const url = await privateSubmissionAssetUrl(ctx, submissionId, path);
        return { path, url };
      } catch (error) {
        // A staged object that fails verification answers 422 in its own words.
        if (error instanceof Response) throw error;
        console.warn('[seo] storing the image failed', { submissionId, field, error });
        return data(
          { error: { type: 'general', message: 'The image couldn’t be stored' } },
          { status: 400 },
        );
      }
    },
    { errorFields: { type: 'general' } },
  );
}
