import type { ClientExtension } from '@curvenote/scms-core';
import {
  error401,
  TrackEvent,
  asSiteSubmissionUrl,
  asSiteWorkUrl,
} from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import { formatSubmissionVersionDTO } from './get.server.js';
import { formatDate, normalizeExplicitTags } from '@curvenote/common';
import { ActivityType, type Prisma } from '@curvenote/scms-db';
import { uuidv7 as uuid } from 'uuidv7';
import type { SiteContext } from '../../../../context.site.server.js';
import { dbGetWorkflowForSubmission } from '../../../../../workflow/utils.server.js';
import { SlackEventType } from '../../../../services/slack.server.js';
import { assertCanLinkJobToSubmissionVersion } from '../../../jobs/access.server.js';

/**
 * Adds a new submission to the database, also making the same entry in the submission history.
 *
 * @param submittedBy
 * @param siteName
 * @param workVersionId
 * @param kind
 * @returns
 */
export async function dbCreateNewSubmissionVersionOnExistingSubmission(
  ctx: SiteContext,
  extensions: ClientExtension[],
  submissionId: string,
  workVersionId: string,
  jobId?: string,
  metadata?: Record<string, any>,
  tags?: string[],
  txIn?: Prisma.TransactionClient,
) {
  if (!ctx.user) throw error401();
  const user = ctx.user;
  // The job id comes from the request: link only a CLI job the caller started (403 otherwise)
  if (jobId) await assertCanLinkJobToSubmissionVersion(ctx, jobId);

  const date_created = formatDate();
  const prisma = await getPrismaClient();

  // Get the workflow for the submission
  const workflow = await dbGetWorkflowForSubmission(ctx, submissionId, extensions);
  const submissionTags = normalizeExplicitTags(tags);

  const run = async (tx: Prisma.TransactionClient) => {
    const sv = await tx.submissionVersion.create({
      data: {
        id: uuid(),
        date_created,
        date_modified: date_created,
        submitted_by: {
          connect: {
            id: user.id,
          },
        },
        status: workflow.initialState,
        tags: submissionTags,
        metadata: metadata ?? undefined,
        work_version: {
          connect: {
            id: workVersionId,
          },
        },
        submission: {
          connect: {
            id: submissionId,
          },
        },
        job: jobId ? { connect: { id: jobId } } : undefined,
      },
      include: {
        submitted_by: true,
        work_version: {
          include: {
            work: true,
          },
        },
        submission: {
          include: {
            kind: true,
            collection: true,
            slugs: true,
            work: true,
          },
        },
      },
    });

    await tx.activity.create({
      data: {
        id: uuid(),
        date_created,
        date_modified: date_created,
        activity_by: {
          connect: {
            id: user.id,
          },
        },
        submission: {
          connect: {
            id: submissionId,
          },
        },
        submission_version: {
          connect: {
            id: sv.id,
          },
        },
        activity_type: ActivityType.SUBMISSION_VERSION_ADDED,
        status: sv.status,
        work_version: {
          connect: {
            id: workVersionId,
          },
        },
      },
      select: { id: true },
    });

    return sv;
  };
  if (txIn) return run(txIn);
  return prisma.$transaction(run);
}

type NewSubmissionVersionNotice = {
  id: string;
  submission_id: string;
  status: string;
  work_version: { work_id: string; title: string };
  submission: { kind: { id: string; name: string }; collection: { id: string; name: string } };
};

export async function notifySubmissionVersionCreated(
  ctx: SiteContext,
  dbo: NewSubmissionVersionNotice,
) {
  await ctx.trackEvent(TrackEvent.SUBMISSION_VERSION_CREATED, {
    submissionId: dbo.submission_id,
    submissionVersionId: dbo.id,
    workId: dbo.work_version.work_id,
    workTitle: dbo.work_version.title,
    kindId: dbo.submission.kind.id,
    kindName: dbo.submission.kind.name,
    collectionId: dbo.submission.collection.id,
    collectionName: dbo.submission.collection.name,
    status: dbo.status,
  });

  const submissionUrl = asSiteSubmissionUrl(ctx.asBaseUrl, ctx.site.name, dbo.submission_id);
  await ctx.sendSlackNotification({
    eventType: SlackEventType.SUBMISSION_VERSION_CREATED,
    message: `New submission version: ${dbo.work_version.title ?? 'Untitled'}`,
    user: ctx.user,
    metadata: {
      title: dbo.work_version.title,
      status: dbo.status,
      site: ctx.site.name,
      collection: dbo.submission.collection.name,
      kind: dbo.submission.kind.name,
      submissionId: dbo.submission_id,
      submissionVersionId: dbo.id,
      submissionUrl,
      workId: dbo.work_version.work_id,
      workUrl: asSiteWorkUrl(ctx.asBaseUrl, ctx.site.name, dbo.work_version.work_id),
    },
  });
}

export default async function (
  ctx: SiteContext,
  extensions: ClientExtension[],
  submissionId: string,
  workVersionId: string,
  jobId?: string,
  metadata?: Record<string, any>,
  tags?: string[],
  tx?: Prisma.TransactionClient,
) {
  if (!ctx.user) throw error401();
  const dbo = await dbCreateNewSubmissionVersionOnExistingSubmission(
    ctx,
    extensions,
    submissionId,
    workVersionId,
    jobId,
    metadata,
    tags,
    tx,
  );

  if (tx) {
    return { id: dbo.id, dbo };
  }

  await notifySubmissionVersionCreated(ctx, dbo);
  return formatSubmissionVersionDTO(ctx, dbo);
}
