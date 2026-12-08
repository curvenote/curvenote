import { formatDate } from '@curvenote/common';
import { ActivityType } from '@curvenote/scms-db';
import type { CategorizeCheck, ClientExtension } from '@curvenote/scms-core';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import { dbGetWorkflowForCollection } from '../../../../../workflow/utils.server.js';
import { peerSendRefusal, startPeerSend } from '../../../../jobs/handlers/peer/start.server.js';
import { notifySubmissionVersionCreated } from '../versions/create.server.js';
import { dbUpdateDraftVersion, type SiteDraft } from './access.server.js';

async function dbSubmitRevision(draft: SiteDraft, status: string, userId: string) {
  const prisma = await getPrismaClient();
  const now = formatDate();
  await prisma.$transaction(async (tx) => {
    const { work_version_id } = await dbUpdateDraftVersion(tx, draft, {
      status,
      date_created: now,
      date_modified: now,
    });
    await tx.activity.create({
      data: {
        id: uuidv7(),
        date_created: now,
        date_modified: now,
        activity_by_id: userId,
        activity_type: ActivityType.SUBMISSION_VERSION_ADDED,
        submission_id: draft.submission.id,
        submission_version_id: draft.id,
        work_version_id,
        status,
      },
      select: { id: true },
    });
  });
}

async function dbGetNewVersionNotice(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  return prisma.submissionVersion.findUniqueOrThrow({
    where: { id: submissionVersionId },
    select: {
      id: true,
      submission_id: true,
      status: true,
      work_version: { select: { work_id: true, title: true } },
      submission: {
        select: {
          kind: { select: { id: true, name: true } },
          collection: { select: { id: true, name: true } },
        },
      },
    },
  });
}

export async function submitRevision(
  ctx: SiteContext,
  extensions: ClientExtension[],
  draft: SiteDraft,
  userId: string,
): Promise<CategorizeCheck> {
  const workflow = await dbGetWorkflowForCollection(
    ctx,
    draft.submission.collection_id,
    extensions,
  );
  const refusal = peerSendRefusal(ctx, extensions, workflow);
  if (refusal) {
    return refusal;
  }
  await dbSubmitRevision(draft, workflow.initialState, userId);
  await startPeerSend(ctx, extensions, draft.id);
  await notifySubmissionVersionCreated(ctx, await dbGetNewVersionNotice(draft.id));
  return { ok: true };
}
