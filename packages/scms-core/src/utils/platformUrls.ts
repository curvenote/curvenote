import { stepSearch } from '../forms/steps.js';

/**
 * Canonical app paths for deep links (Slack, email, etc.).
 */

/** App-router path to a submission under a site workspace (`/app/sites/...`). */
export function siteSubmissionAppPath(siteName: string, submissionId: string) {
  return `/app/sites/${siteName}/submissions/${submissionId}`;
}

export function asSiteSubmissionUrl(
  asBaseUrl: (path: string) => string,
  siteName?: string,
  submissionId?: string,
) {
  if (!siteName || !submissionId) return undefined;
  return asBaseUrl(siteSubmissionAppPath(siteName, submissionId));
}

export function platformMessageAppPath(messageId: string) {
  return `/app/platform/messages/${messageId}`;
}

export function asPlatformMessageUrl(asBaseUrl: (path: string) => string, messageId: string) {
  return asBaseUrl(platformMessageAppPath(messageId));
}

/**
 * App-router path to a work root page (e.g. `/app/works/${workId}`).
 * Note: submission routes are site-scoped; the work root itself is global.
 */
export function siteWorkAppPath(workId: string) {
  return `/app/works/${workId}`;
}

/**
 * Full URL for a work root.
 *
 * `siteName` is accepted for API symmetry with other helpers but is currently unused.
 */
export function asSiteWorkUrl(
  asBaseUrl: (path: string) => string,
  _siteName?: string,
  workId?: string,
) {
  if (!workId) return undefined;
  return asBaseUrl(siteWorkAppPath(workId));
}

type DraftAddress = {
  workId: string;
  siteName: string;
  submissionVersionId: string;
};

export function draftSubmissionPath(
  { workId, siteName, submissionVersionId }: DraftAddress,
  stepIndex?: number,
): string {
  const path = `/app/works/${workId}/site/${siteName}/submission/${submissionVersionId}`;
  return stepIndex === undefined ? path : `${path}${stepSearch(stepIndex)}`;
}

export function isSubmissionPagePath(pathname: string, workId: string): boolean {
  const workSite = `/app/works/${workId}/site/`;
  if (!pathname.startsWith(workSite)) {
    return false;
  }
  const [siteName, page, submissionVersionId, ...rest] = pathname
    .slice(workSite.length)
    .split('/')
    .filter(Boolean);
  return !!siteName && page === 'submission' && !!submissionVersionId && rest.length === 0;
}
