import { formatDate } from '@curvenote/common';
import { ActivityType } from '@curvenote/scms-db';
import {
  error401,
  error403,
  type CategorizeCheck,
  type CategorizeChoice,
  type ClientExtension,
  type SiteSubmitScopeExtension,
} from '@curvenote/scms-core/server';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import { userCanSubmitToSite } from '../../../../scopes.helpers.server.js';
import { peerSendRefusal, startPeerSend } from '../../../../jobs/handlers/peer/start.server.js';
import { dbGetWorkflowForCollection } from '../../../../../workflow/utils.server.js';
import { notifyNewSubmissionCreated } from '../create.server.js';
import {
  dbUpdateDraftVersion,
  getOwnedDraftWithoutForm,
  getOwnedFormDraft,
  type SiteDraft,
} from './access.server.js';
import { dbCheckCategorizeChoice } from './categorize.server.js';
import { draftLane } from './lane.server.js';
import { submitRevision } from './submitRevision.server.js';

const FILES_CHANGED = 'Files changed while you were submitting. Check the files and submit again.';

type SubmitDraftWrite = Required<CategorizeChoice> & {
  draft: SiteDraft;
  status: string;
  userId: string;
};

async function dbSubmitDraft({ draft, collectionId, kindId, status, userId }: SubmitDraftWrite) {
  const prisma = await getPrismaClient();
  const now = formatDate();
  await prisma.$transaction(async (tx) => {
    const { work_version_id } = await dbUpdateDraftVersion(tx, draft, {
      status,
      date_created: now,
      date_modified: now,
    });
    await tx.submission.update({
      where: { id: draft.submission.id },
      data: {
        collection_id: collectionId,
        kind_id: kindId,
        date_created: now,
        date_modified: now,
      },
    });
    await tx.activity.updateMany({
      where: { submission_version_id: draft.id, activity_type: 'NEW_SUBMISSION' },
      data: { date_created: now, date_modified: now, kind_id: kindId, work_version_id },
    });
    await tx.activity.create({
      data: {
        id: uuidv7(),
        date_created: now,
        date_modified: now,
        activity_by_id: userId,
        activity_type: ActivityType.SUBMISSION_VERSION_STATUS_CHANGE,
        submission_id: draft.submission.id,
        submission_version_id: draft.id,
        status,
      },
      select: { id: true },
    });
  });
}

async function dbGetNewSubmissionNotice(submissionId: string, submissionVersionId: string) {
  const prisma = await getPrismaClient();
  return prisma.submission.findUniqueOrThrow({
    where: { id: submissionId },
    select: {
      id: true,
      kind: { select: { id: true, name: true } },
      collection: { select: { id: true, name: true } },
      versions: {
        where: { id: submissionVersionId },
        select: {
          id: true,
          status: true,
          work_version: { select: { work_id: true, title: true } },
        },
      },
    },
  });
}

async function submitFirstDraft(
  ctx: SiteContext,
  extensions: ClientExtension[],
  draft: SiteDraft,
  userId: string,
): Promise<CategorizeCheck> {
  const check = await dbCheckCategorizeChoice(ctx.site.id, {
    collectionId: draft.submission.collection_id,
    kindId: draft.submission.kind_id,
  });
  if (!check.ok) {
    return check;
  }
  const workflow = await dbGetWorkflowForCollection(ctx, check.choice.collectionId, extensions);
  const refusal = peerSendRefusal(ctx, extensions, workflow);
  if (refusal) {
    return refusal;
  }
  await dbSubmitDraft({
    ...check.choice,
    draft,
    status: workflow.initialState,
    userId,
  });
  await startPeerSend(ctx, extensions, draft.id);
  await notifyNewSubmissionCreated(
    ctx,
    await dbGetNewSubmissionNotice(draft.submission.id, draft.id),
    false,
  );
  return { ok: true };
}

export async function submit(
  ctx: SiteContext,
  extensions: Array<ClientExtension & SiteSubmitScopeExtension>,
  submissionVersionId: string,
): Promise<CategorizeCheck> {
  const user = ctx.user;
  if (!user) {
    throw error401();
  }
  const draft = await getOwnedFormDraft(ctx, submissionVersionId);
  return submitOwnedDraft(ctx, extensions, draft, user);
}

/**
 * Submit a draft without a form: one an extension keeps itself, already in its
 * collection and kind. It takes the workflow's first state and sends the same
 * notices as a form draft. A form draft is refused: its form submits it (`submit`).
 */
export async function submitDraftWithoutForm(
  ctx: SiteContext,
  extensions: Array<ClientExtension & SiteSubmitScopeExtension>,
  submissionVersionId: string,
): Promise<CategorizeCheck> {
  const user = ctx.user;
  if (!user) {
    throw error401();
  }
  const draft = await getOwnedDraftWithoutForm(ctx, submissionVersionId);
  return submitOwnedDraft(ctx, extensions, draft, user);
}

async function submitOwnedDraft(
  ctx: SiteContext,
  extensions: Array<ClientExtension & SiteSubmitScopeExtension>,
  draft: SiteDraft,
  user: NonNullable<SiteContext['user']>,
): Promise<CategorizeCheck> {
  if (!userCanSubmitToSite(user, ctx.site, extensions)) {
    throw error403('You can no longer submit to this site');
  }
  if (draftLane(draft) !== 'confirmed') {
    return { ok: false, message: FILES_CHANGED };
  }
  if (draft.revision) {
    return submitRevision(ctx, extensions, draft, user.id);
  }
  return submitFirstDraft(ctx, extensions, draft, user.id);
}
