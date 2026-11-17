import type { Prisma } from '@curvenote/scms-db';
import { siteWorkDtoSelect, siteWorkSubmissionSelect } from '../../../../prisma.selects.server.js';
import { submissionTagRefsSelect } from '../../tags/format.server.js';

/**
 * `siteWorkDtoSelect` plus the editorial tags of the submission.
 *
 * Used by `GET /v1/sites/:siteName/works/:workIdOrSlug/published`. The works
 * listing selects the same tags with `submissionTagRefsSelect` in its own select.
 * The shared selects stay narrow so the DOI endpoint keeps its current payload
 * and query cost.
 */
export const publishedSiteWorkWithTagsSelect = {
  ...siteWorkDtoSelect,
  submission: {
    select: {
      ...siteWorkSubmissionSelect,
      // No `id`: external consumers key on the site-unique, URL-safe `name`.
      tags: submissionTagRefsSelect,
    },
  },
} satisfies Prisma.SubmissionVersionSelect;

export type PublishedSiteWorkWithTagsRow = Prisma.SubmissionVersionGetPayload<{
  select: typeof publishedSiteWorkWithTagsSelect;
}>;
