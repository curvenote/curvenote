import { stepSearch } from '@curvenote/scms-core';

type DraftAddress = {
  workId: string;
  siteName: string;
  submissionVersionId: string;
};

export function draftHref(
  { workId, siteName, submissionVersionId }: DraftAddress,
  stepIndex?: number,
): string {
  const path = `/app/works/${workId}/site/${siteName}/submission/${submissionVersionId}`;
  return stepIndex === undefined ? path : `${path}${stepSearch(stepIndex)}`;
}
