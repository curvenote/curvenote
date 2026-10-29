import { formatDate } from '@curvenote/common';
import { ActivityType } from '@curvenote/scms-db';
import {
  error401,
  error403,
  type CategorizeCheck,
  type CategorizeChoice,
  type ClientExtension,
} from '@curvenote/scms-core';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import { userCanSubmitToSite } from '../../../../scopes.helpers.server.js';
import { dbGetWorkflowForCollection } from '../../../../../workflow/utils.server.js';
import { notifyNewSubmissionCreated } from '../create.server.js';
import { dbUpdateDraftVersion, getOwnedFormDraft, type FormDraft } from './access.server.js';
import { dbCheckCategorizeChoice, type DraftChoice } from './categorize.server.js';
import { submitRevision } from './submitRevision.server.js';

type SubmitDraftWrite = Required<CategorizeChoice> & {
  submissionVersionId: string;
  submissionId: string;
  status: string;
  userId: string;
};

async function dbSubmitDraft({
  submissionVersionId,
  submissionId,
  collectionId,
  kindId,
  status,
  userId,
}: SubmitDraftWrite) {
  const prisma = await getPrismaClient();
  const now = formatDate();
  await prisma.$transaction(async (tx) => {
    const { work_version_id } = await dbUpdateDraftVersion(tx, submissionVersionId, {
      status,
      date_created: now,
      date_modified: now,
    });
    await tx.submission.update({
      where: { id: submissionId },
      data: {
        collection_id: collectionId,
        kind_id: kindId,
        date_created: now,
        date_modified: now,
      },
    });
    await tx.activity.updateMany({
      where: { submission_version_id: submissionVersionId, activity_type: 'NEW_SUBMISSION' },
      data: { date_created: now, date_modified: now, kind_id: kindId, work_version_id },
    });
    await tx.activity.create({
      data: {
        id: uuidv7(),
        date_created: now,
        date_modified: now,
        activity_by_id: userId,
        activity_type: ActivityType.SUBMISSION_VERSION_STATUS_CHANGE,
        submission_id: submissionId,
        submission_version_id: submissionVersionId,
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
  draft: FormDraft,
  choice: CategorizeChoice,
  userId: string,
): Promise<CategorizeCheck> {
  const check = await dbCheckCategorizeChoice(ctx.site.id, choice);
  if (!check.ok) {
    return check;
  }
  const workflow = await dbGetWorkflowForCollection(ctx, check.choice.collectionId, extensions);
  await dbSubmitDraft({
    ...check.choice,
    submissionVersionId: draft.id,
    submissionId: draft.submission.id,
    status: workflow.initialState,
    userId,
  });
  await notifyNewSubmissionCreated(
    ctx,
    await dbGetNewSubmissionNotice(draft.submission.id, draft.id),
    false,
  );
  return { ok: true };
}

export async function submit(
  ctx: SiteContext,
  extensions: ClientExtension[],
  { submissionVersionId, ...choice }: DraftChoice,
): Promise<CategorizeCheck> {
  const user = ctx.user;
  if (!user) {
    throw error401();
  }
  const draft = await getOwnedFormDraft(ctx, submissionVersionId);
  if (!userCanSubmitToSite(user, ctx.site)) {
    throw error403('You can no longer submit to this site');
  }
  if (draft.revision) {
    return submitRevision(ctx, extensions, draft, user.id);
  }
  return submitFirstDraft(ctx, extensions, draft, choice, user.id);
}
