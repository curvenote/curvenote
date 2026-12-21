import type { Context } from '../../context.server.js';
import type { CreateJob, SubmissionPublishedEmailProps } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import { dbStartJob, dbUpdateJob } from './db.server.js';
import type { StorageBackend } from '../../storage/backend.server.js';
import { createFolder } from '../../storage/folder.server.js';
import { KnownBuckets } from '../../storage/constants.server.js';
import { validate } from '../../../api.schemas.js';
import type { PublishJobResults } from './schemas.server.js';
import { CreatePublishJobPayloadSchema } from './schemas.server.js';
import * as slugs from '../../loaders/sites/submissions/slugs.server.js';
import {
  httpError,
  KnownResendEvents,
  asSiteSubmissionUrl,
  ensureTrailingSlash,
  publishedEmailSubject,
} from '@curvenote/scms-core/server';
import { cancelSubmissionVersionTransitionOnJobFailure } from './cancelSubmissionVersionTransition.server.js';
import { updateCdnOnWorkVersion, validateSitePublishingScopes } from './utils.server.js';
import { SiteContext } from '../../context.site.server.js';
import { $updateSubmissionVersion } from '../../db.server.js';
import { SlackEventType } from '../../services/slack.server.js';
import { createSiteRootUrl } from '../../domains.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { copySubmissionAssetsToPublic } from '../../submission-assets.server.js';
import type { TemplatedResendEmail } from '../../services/emails/resend.server.js';

/**
 * Publish a submission version to the public CDN
 * @param ctx - The context object
 * @param data - The job creation data object containing:
 *   - id: string - UUID of the job
 *   - job_type: string - Type of job (should be PUBLISH)
 *   - payload: {
 *       site_id: string - UUID of the site
 *       user_id: string - ID of the user initiating the publish
 *       submission_version_id: string - UUID of the submission version to publish
 *       cdn: string - URL of the source CDN
 *       key: string - UUID of the content to publish
 *     }
 *   - status?: JobStatus - Optional initial status
 *   - results?: Record<string, any> - Optional initial results
 * @param storageBackend - The storage backend to use for file operations
 * @returns The updated job
 */
export async function publishHandler(
  ctx: Context,
  data: CreateJob,
  storageBackend?: StorageBackend,
) {
  const { submission_version_id, cdn, key, user_id, date_published, updates_slug } = validate(
    CreatePublishJobPayloadSchema,
    data.payload,
  );

  console.log('[publishHandler] start', {
    job_id: data.id,
    submission_version_id,
    user_id,
    cdn,
    key,
    date_published,
    updates_slug,
    has_storage_backend: Boolean(storageBackend),
  });

  await validateSitePublishingScopes(ctx, submission_version_id);

  const jobId = data.id;
  await dbStartJob({ ...data, status: JobStatus.RUNNING });
  // currently implemented as a long running task in the job response handler
  // must complete before a response is sent, could be moved to another endpoint if needed
  // as we create a job to start with clients/callers can fire-and-forget if they choose

  // Some workflows (e.g. "register" where content lives outside SCMS storage) may point at an
  // external CDN that is not one of our managed buckets. In that case, we skip all storage moves
  // and only update submission/work-version state.
  const sourceBucket = storageBackend?.knownBucketFromCDN(cdn) ?? null;
  const shouldMoveFiles = Boolean(storageBackend && sourceBucket);
  console.log('[publishHandler] storage plan', {
    job_id: data.id,
    source_bucket: sourceBucket,
    should_move_files: shouldMoveFiles,
    cdn,
    key,
  });
  if (shouldMoveFiles) {
    storageBackend!.ensureConnection(sourceBucket as any);
  }

  let results: PublishJobResults = {
    cdn,
    key,
    files_transfered: false,
    date_published_updated: false,
    slug_updated: false,
  };
  if (shouldMoveFiles) {
    const folder = createFolder(storageBackend!, key, sourceBucket as any);
    let exists: boolean;
    try {
      exists = await folder.exists();
    } catch (error) {
      console.error('[publishHandler] source folder exists() failed', {
        job_id: data.id,
        bucket: sourceBucket,
        key,
        error,
      });
      throw error;
    }
    console.log('[publishHandler] source folder check', {
      job_id: data.id,
      bucket: sourceBucket,
      key,
      exists,
    });
    if (!exists) {
      const message = `Folder does not exist ${ensureTrailingSlash(cdn)}${key}`;
      console.warn('[publishHandler] source missing', {
        job_id: data.id,
        cdn,
        key,
        bucket: sourceBucket,
      });
      await cancelSubmissionVersionTransitionOnJobFailure({
        submission_version_id,
        job_id: jobId,
        user_id,
        error: message,
        job_type: data.job_type,
      });
      await dbUpdateJob(jobId, {
        status: JobStatus.FAILED,
        message,
        results: { files_transfered: false },
      });
      throw httpError(422, message);
    }

    // copy files to new location
    try {
      console.log('[publishHandler] copying to pub bucket', {
        job_id: data.id,
        from_bucket: sourceBucket,
        to_bucket: KnownBuckets.pub,
        key,
      });
      await folder.copy({ bucket: KnownBuckets.pub, path: key });
      results = { files_transfered: true };
      await dbUpdateJob(jobId, {
        status: JobStatus.RUNNING,
        message: 'Files transferred to new location',
        results,
      });
    } catch (error) {
      const message = 'Error copying folder';
      console.warn('[publishHandler] copy failed', {
        job_id: data.id,
        from_bucket: sourceBucket,
        to_bucket: KnownBuckets.pub,
        key,
        error,
      });
      await dbUpdateJob(jobId, {
        status: JobStatus.FAILED,
        message,
        results,
      });
      throw httpError(422, message, { message, error });
    }
  }

  // The submission's own assets (sub/<submissionId>/) go public with it, before the status
  // changes, so a published submission never points at images that aren't there.
  if (storageBackend) {
    const prisma = await getPrismaClient();
    const { submission_id } = await prisma.submissionVersion.findUniqueOrThrow({
      where: { id: submission_version_id },
      select: { submission_id: true },
    });
    try {
      const copied = await copySubmissionAssetsToPublic(storageBackend, submission_id);
      results = { ...results, submission_assets_published: copied };
    } catch (error) {
      const message = 'Error copying the submission’s assets';
      console.warn('[publishHandler] submission assets copy failed', {
        job_id: data.id,
        submission_id,
        error,
      });
      await dbUpdateJob(jobId, { status: JobStatus.FAILED, message, results });
      throw httpError(422, message, { message, error });
    }
  }

  // If we moved files, point at the public bucket CDN; otherwise keep the existing CDN (external).
  let newCdn = cdn;
  if (shouldMoveFiles) {
    newCdn = storageBackend!.cdnFromKnownBucket(KnownBuckets.pub) ?? '';
    if (!newCdn) throw httpError(500, 'Public CDN not registered');
  }
  if (!newCdn.endsWith('/')) newCdn += '/';
  console.log('[publishHandler] updating work version cdn', {
    job_id: data.id,
    submission_version_id,
    new_cdn: newCdn,
    moved_files: shouldMoveFiles,
  });

  // update submission's work version with new cdn details
  await updateCdnOnWorkVersion(submission_version_id, newCdn, jobId, results);

  // update submission status to PUBLISHED
  let updated: Awaited<ReturnType<typeof $updateSubmissionVersion>>;
  try {
    updated = await $updateSubmissionVersion(user_id, submission_version_id, {
      status: 'PUBLISHED',
      transition: undefined, // clear the transition
      date_published: date_published,
      jobId: jobId ?? undefined, // clear the jobId
    });
  } catch (error) {
    const message = 'Error updating submission status';
    console.log(message, error);
    await dbUpdateJob(jobId, {
      status: JobStatus.FAILED,
      message,
      results,
    });
    throw httpError(422, message, { message, error, submission_version_id });
  }

  // TODO: update from job
  // Handle slug updates based on transition properties
  if (updates_slug) {
    const slugResult = await slugs.apply(new SiteContext(ctx, updated.submission.site), updated);
    if (slugResult instanceof Response) {
      throw slugResult;
    }
    if (slugResult) {
      results = { ...results, slug_updated: true };
    }
  }
  const siteUrl = ctx.$config.app?.renderServiceUrl ?? createSiteRootUrl(updated.submission.site);
  const slug =
    updated.submission.slugs.find((s) => s.primary)?.slug ?? updated.work_version.work_id;
  const url = `${siteUrl}/articles/${slug}`;
  const siteName = updated.submission?.site?.name;

  await ctx.sendSlackNotification({
    eventType: SlackEventType.SUBMISSION_STATUS_CHANGED,
    message: 'Submission status changed to PUBLISHED',
    user: { id: user_id },
    metadata: {
      url,
      status: 'PUBLISHED',
      site: siteName,
      submissionId: updated.submission?.id ?? 'unknown',
      submissionVersionId: submission_version_id ?? 'unknown',
      submissionUrl: asSiteSubmissionUrl(ctx.asBaseUrl, siteName, updated.submission?.id),
    },
  });

  // Only send email if this is the only published version for the submission
  const prisma = await getPrismaClient();
  const publishedVersionCount = await prisma.submissionVersion.count({
    where: {
      submission: {
        id: updated.submission_id,
      },
      status: 'PUBLISHED',
    },
  });
  if (publishedVersionCount === 1) {
    const emails: TemplatedResendEmail<
      typeof KnownResendEvents.SUBMISSION_PUBLISHED,
      SubmissionPublishedEmailProps
    >[] = [];
    updated.work_version.author_details?.forEach((author) => {
      if (
        author &&
        typeof author === 'object' &&
        'email' in author &&
        typeof author.email === 'string'
      ) {
        emails.push({
          eventType: KnownResendEvents.SUBMISSION_PUBLISHED,
          to: author.email,
          subject: publishedEmailSubject(updated.work_version.title),
          templateProps: {
            submissionTitle: updated.work_version.title,
            siteTitle: updated.submission.site.title,
            publishedUrl: url,
            authorName: author.name as string | undefined,
          },
        });
      }
    });
    await ctx.sendEmailBatch(emails);
  }
  results = { ...results, submission_updated: true, date_published_updated: !!date_published };
  const job = await dbUpdateJob(jobId, {
    status: JobStatus.COMPLETED,
    message: 'Publishing complete.',
    results,
  });

  console.log('[publishHandler] complete', {
    job_id: data.id,
    submission_version_id,
    results,
  });

  return job;
}
