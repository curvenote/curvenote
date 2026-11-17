import { withResumeStep, type ResumeStep } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import { dbUpdateDraftVersion, getOwnedFormDraft } from './access.server.js';

export async function saveResumeStep(
  ctx: SiteContext,
  submissionVersionId: string,
  resumeStep: ResumeStep,
): Promise<void> {
  const draft = await getOwnedFormDraft(ctx, submissionVersionId);
  const prisma = await getPrismaClient();
  await prisma.$transaction((tx) =>
    dbUpdateDraftVersion(tx, draft, { metadata: withResumeStep(draft.metadata, resumeStep) }),
  );
}
