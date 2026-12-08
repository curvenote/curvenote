import type { Workflow } from '@curvenote/scms-core';

export function getSubmissionStatusMessage({
  workflow,
  status,
  siteTitle,
}: {
  workflow: Workflow;
  status: string;
  siteTitle: string;
}): string {
  const state = workflow.states[status];
  const label = (state?.label ?? status).toLowerCase();
  if (state?.messages?.user) return state.messages.user;
  if (state?.published) return `This version is published on ${siteTitle}.`;
  if (state?.tags.includes('error')) return `${siteTitle} closed this version as ${label}.`;
  if (state?.inbox) return `${siteTitle} editors are reviewing this submission.`;
  return `This version is ${label} on ${siteTitle}.`;
}

export type SubmissionStatusWarning = {
  title: string;
  label: string;
  nextStepTitle: string | null;
  message: string;
};

export function getSubmissionStatusWarning({
  workflow,
  status,
  siteTitle,
}: {
  workflow: Workflow;
  status: string;
  siteTitle: string;
}): SubmissionStatusWarning | null {
  const state = workflow.states[status];
  if (!state?.tags.includes('warning')) {
    return null;
  }
  return {
    title: state.messages?.userTitle ?? state.label,
    label: state.label,
    nextStepTitle: state.messages?.userNextStep ?? null,
    message: getSubmissionStatusMessage({ workflow, status, siteTitle }),
  };
}

type ListedSubmissionVersion = { id: string; date_created: string };

export function getLaterSubmissionVersion<T extends ListedSubmissionVersion>(
  newestFirst: T[],
  viewingId: string,
): T | null {
  const index = newestFirst.findIndex((version) => version.id === viewingId);
  if (index <= 0) {
    return null;
  }
  return newestFirst[index - 1];
}
