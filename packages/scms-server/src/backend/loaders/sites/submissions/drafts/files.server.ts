import { formatDate } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import {
  checkFilesAnswers,
  withAnswerSlots,
  withFilesAnswers,
  workFileSchema,
  type FilesAnswers,
  type FilesPosted,
  type FilesStepConfig,
  type StepCheck,
  type WorkFile,
} from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import { getOwnedFormDraft, saveDraftMetadata } from './access.server.js';

export async function dbGetDraftWorkFiles(workVersionId: string): Promise<WorkFile[]> {
  const prisma = await getPrismaClient();
  const version = await prisma.workVersion.findUnique({
    where: { id: workVersionId },
    select: { metadata: true },
  });
  const files = (version?.metadata as { files?: Record<string, unknown> } | null)?.files ?? {};
  return Object.values(files).flatMap((file) => {
    const parsed = workFileSchema.safeParse(file);
    return parsed.success ? [parsed.data] : [];
  });
}

type SaveFiles = {
  submissionVersionId: string;
  step: FilesStepConfig;
  posted: FilesPosted;
  complete: boolean;
  leftOutSlot: string;
};

const MAX_SLOT_WRITE_ATTEMPTS = 5;

type ChosenSlots = { answers: FilesAnswers; leftOutSlot: string };

async function dbMoveFilesToChosenSlots(
  tx: Prisma.TransactionClient,
  workVersionId: string,
  { answers, leftOutSlot }: ChosenSlots,
): Promise<boolean> {
  for (let attempt = 0; attempt < MAX_SLOT_WRITE_ATTEMPTS; attempt++) {
    const current = await tx.workVersion.findFirst({
      where: { id: workVersionId, draft: true },
      select: { metadata: true, occ: true },
    });
    if (!current) {
      return true;
    }
    const { count } = await tx.workVersion.updateMany({
      where: { id: workVersionId, draft: true, occ: current.occ },
      data: {
        metadata: withAnswerSlots(current.metadata, answers, leftOutSlot),
        occ: { increment: 1 },
      },
    });
    if (count > 0) {
      return true;
    }
  }
  return false;
}

export async function saveFiles(
  ctx: SiteContext,
  { submissionVersionId, step, posted, complete, leftOutSlot }: SaveFiles,
): Promise<StepCheck> {
  const draft = await getOwnedFormDraft(ctx, submissionVersionId);
  const workFiles = await dbGetDraftWorkFiles(draft.work_version_id);
  const check = checkFilesAnswers(step, workFiles, posted, { complete });
  if (!check.ok) {
    return check;
  }
  const answers = check.answers;
  const change = {
    metadata: (current: Prisma.JsonValue) => withFilesAnswers(current, answers),
    data: { date_modified: formatDate() },
  };
  return saveDraftMetadata(draft, {
    ...change,
    inTransaction: (tx) =>
      dbMoveFilesToChosenSlots(tx, draft.work_version_id, { answers, leftOutSlot }),
  });
}
