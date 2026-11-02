import { formatDate } from '@curvenote/common';
import {
  checkFilesAnswers,
  withFilesAnswers,
  workFileSchema,
  type FilesPosted,
  type FilesStepConfig,
  type StepCheck,
  type WorkFile,
} from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import { dbUpdateDraftVersion, getOwnedFormDraft } from './access.server.js';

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
};

export async function saveFiles(
  ctx: SiteContext,
  { submissionVersionId, step, posted, complete }: SaveFiles,
): Promise<StepCheck> {
  const draft = await getOwnedFormDraft(ctx, submissionVersionId);
  const workFiles = await dbGetDraftWorkFiles(draft.work_version_id);
  const check = checkFilesAnswers(step, workFiles, posted, { complete });
  if (!check.ok) {
    return check;
  }
  const prisma = await getPrismaClient();
  await prisma.$transaction((tx) =>
    dbUpdateDraftVersion(tx, draft, {
      date_modified: formatDate(),
      metadata: withFilesAnswers(draft.metadata, check.answers),
    }),
  );
  return { ok: true };
}
