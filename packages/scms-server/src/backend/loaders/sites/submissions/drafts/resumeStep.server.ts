import { withResumeStep, type ResumeStep, type StepCheck } from '@curvenote/scms-core/server';
import type { SiteContext } from '../../../../context.site.server.js';
import { getOwnedFormDraft, saveDraftMetadata } from './access.server.js';

export async function saveResumeStep(
  ctx: SiteContext,
  submissionVersionId: string,
  resumeStep: ResumeStep,
): Promise<StepCheck> {
  const draft = await getOwnedFormDraft(ctx, submissionVersionId);
  return saveDraftMetadata(draft, { metadata: (current) => withResumeStep(current, resumeStep) });
}
