import { formatDate } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import {
  defaultCategorizeChoice,
  error401,
  formTemplateStamp,
  readAcceptedStatements,
  readFilesAnswers,
  withFilesAnswers,
  withFormAnswers,
  type FormTemplate,
} from '@curvenote/scms-core/server';
import { uuidv7 as uuid } from 'uuidv7';
import type { SiteContext } from '../../../../context.site.server.js';
import { dbCreateNewSubmission } from '../create.server.js';
import { dbUpdateDraftMetadata, dbUpdateDraftVersion, errorDraftChanged } from './access.server.js';
import { dbGetCategorizeData } from './categorizeData.server.js';

export async function create(
  ctx: SiteContext,
  workVersionId: string,
  form: FormTemplate,
  tx: Prisma.TransactionClient,
): Promise<{ id: string } | null> {
  if (!ctx.user) {
    throw error401();
  }
  const { collections, siteKinds } = await dbGetCategorizeData(ctx.site.id, tx);
  const choice = defaultCategorizeChoice(collections, siteKinds);
  if (!choice) {
    return null;
  }
  const submission = await dbCreateNewSubmission(
    ctx.user,
    ctx.site.name,
    workVersionId,
    choice.kindId,
    'DRAFT',
    undefined,
    choice.collectionId,
    { form: formTemplateStamp(form) },
    undefined,
    tx,
  );
  return { id: submission.versions[0].id };
}

export async function createOnSubmission(
  ctx: SiteContext,
  submissionId: string,
  workVersionId: string,
  form: FormTemplate,
  tx: Prisma.TransactionClient,
): Promise<{ id: string }> {
  if (!ctx.user) {
    throw error401();
  }
  const now = formatDate();
  const version = await tx.submissionVersion.create({
    data: {
      id: uuid(),
      date_created: now,
      date_modified: now,
      status: 'DRAFT',
      metadata: { form: formTemplateStamp(form) },
      submitted_by: { connect: { id: ctx.user.id } },
      work_version: { connect: { id: workVersionId } },
      submission: { connect: { id: submissionId } },
    },
  });
  return { id: version.id };
}

type ReopenedDraft = { id: string; work_version_id: string };

function withAnswersForNewWorkVersion(metadata: unknown): Prisma.InputJsonObject {
  let next = (metadata ?? {}) as Prisma.InputJsonObject;
  const files = readFilesAnswers(next);
  if (files) {
    next = withFilesAnswers(next, { ...files, certified: false });
  }
  if (Object.keys(readAcceptedStatements(next)).length > 0) {
    next = withFormAnswers(next, { statements: {} });
  }
  return next;
}

export async function reopen(
  tx: Prisma.TransactionClient,
  draft: ReopenedDraft,
  workVersionId: string,
): Promise<{ id: string }> {
  const data = { work_version_id: workVersionId, date_modified: formatDate() };
  if (draft.work_version_id === workVersionId) {
    await dbUpdateDraftVersion(tx, draft, data);
  } else {
    const updated = await dbUpdateDraftMetadata(tx, draft, {
      metadata: withAnswersForNewWorkVersion,
      data,
    });
    if (!updated) {
      throw errorDraftChanged();
    }
  }
  return { id: draft.id };
}
