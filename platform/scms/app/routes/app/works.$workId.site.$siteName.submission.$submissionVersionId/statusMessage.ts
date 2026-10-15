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
