import { sites, type SecureContext } from '@curvenote/scms-server';
import {
  draftSubmissionPath,
  readQuestionAnswers,
  resumeStepIndex,
  type DraftForm,
} from '@curvenote/scms-core';
import { draftForm } from '../works.$workId.site.$siteName.submission.$submissionVersionId/newWorkDraft.server';
import { hasWorkFiles } from '../works.$workId.site.$siteName.submission.$submissionVersionId/newWorkSteps.server';

type OpenDraft = Awaited<ReturnType<typeof sites.submissions.drafts.dbGetUserDraftsOnSite>>[number];

export type DraftInProgress = {
  submissionVersionId: string;
  workId: string;
  workVersionId: string;
  path: string;
  workTitle: string;
  dateCreated: string;
  dateModified: string;
  stepTitle: string;
  fileCount: number;
};

function hasAnswers(draft: OpenDraft): boolean {
  return Object.keys(readQuestionAnswers(draft.draftMetadata)).length > 0;
}

export function isUntouchedStart(draft: OpenDraft): boolean {
  return draft.workVersionDraft && !hasWorkFiles(draft.metadata) && !hasAnswers(draft);
}

type OpenableDraft = { draft: OpenDraft; form: DraftForm };

export async function draftsInProgress(
  ctx: SecureContext,
  drafts: OpenDraft[],
): Promise<OpenableDraft[]> {
  const started = drafts.filter((draft) => !isUntouchedStart(draft));
  const changeable = await Promise.all(
    started.map((draft) => sites.submissions.drafts.userCanChangeDraft(ctx.user, draft.workId)),
  );
  return started.flatMap((draft, index) => {
    if (!changeable[index]) {
      return [];
    }
    const form = draftForm(ctx, draft);
    if (!form) {
      return [];
    }
    return [{ draft, form }];
  });
}

export function openDraftPath(siteName: string, draft: OpenDraft): string {
  return draftSubmissionPath({
    workId: draft.workId,
    siteName,
    submissionVersionId: draft.submissionVersionId,
  });
}

function fileCount(metadata: unknown): number {
  const files = (metadata as { files?: Record<string, unknown> } | null)?.files;
  return Object.keys(files ?? {}).length;
}

type DraftRowSource = OpenableDraft & { siteName: string };

export function draftInProgressRow({ siteName, draft, form }: DraftRowSource): DraftInProgress {
  const stepIndex = resumeStepIndex(form, draft.draftMetadata) ?? 0;
  return {
    submissionVersionId: draft.submissionVersionId,
    workId: draft.workId,
    workVersionId: draft.workVersionId,
    path: openDraftPath(siteName, draft),
    workTitle: draft.workTitle ?? '',
    dateCreated: draft.dateCreated,
    dateModified: draft.dateModified,
    stepTitle: form.steps[stepIndex].title,
    fileCount: fileCount(draft.metadata),
  };
}
