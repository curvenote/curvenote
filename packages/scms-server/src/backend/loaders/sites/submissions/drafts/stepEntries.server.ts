import { formatDate } from '@curvenote/common';
import {
  checkQuestionAnswers,
  checkStatements,
  withStepEntries,
  type QuestionAnswers,
  type QuestionsStepConfig,
  type StatementsStepConfig,
  type StepCheck,
  type StepEntriesCheck,
} from '@curvenote/scms-core/server';
import type { SiteContext } from '../../../../context.site.server.js';
import { getOwnedFormDraft, saveDraftMetadata } from './access.server.js';

type SaveStepEntries = {
  submissionVersionId: string;
  step: QuestionsStepConfig | StatementsStepConfig;
  check: StepEntriesCheck;
};

async function saveStepEntries(
  ctx: SiteContext,
  { submissionVersionId, step, check }: SaveStepEntries,
): Promise<StepCheck> {
  const draft = await getOwnedFormDraft(ctx, submissionVersionId);
  if (!check.ok) {
    return check;
  }
  return saveDraftMetadata(draft, {
    metadata: (current) => withStepEntries(current, step, check.entries),
    data: { date_modified: formatDate() },
  });
}

type SaveQuestions = {
  submissionVersionId: string;
  step: QuestionsStepConfig;
  posted: QuestionAnswers;
  complete: boolean;
};

export function saveQuestions(
  ctx: SiteContext,
  { submissionVersionId, step, posted, complete }: SaveQuestions,
): Promise<StepCheck> {
  const check = checkQuestionAnswers(step, posted, { complete });
  return saveStepEntries(ctx, { submissionVersionId, step, check });
}

type SaveStatements = {
  submissionVersionId: string;
  step: StatementsStepConfig;
  posted: string[];
  complete: boolean;
};

export function saveStatements(
  ctx: SiteContext,
  { submissionVersionId, step, posted, complete }: SaveStatements,
): Promise<StepCheck> {
  const check = checkStatements(step, posted, { complete });
  return saveStepEntries(ctx, { submissionVersionId, step, check });
}
