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
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import { dbUpdateDraftVersion, getOwnedFormDraft } from './access.server.js';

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
  const prisma = await getPrismaClient();
  await prisma.$transaction((tx) =>
    dbUpdateDraftVersion(tx, draft, {
      date_modified: formatDate(),
      metadata: withStepEntries(draft.metadata, step, check.entries),
    }),
  );
  return { ok: true };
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
