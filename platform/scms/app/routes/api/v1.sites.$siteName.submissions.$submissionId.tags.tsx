import type { Route } from './+types/v1.sites.$siteName.submissions.$submissionId.tags';
import { z } from 'zod';
import { error405, site, TrackEvent } from '@curvenote/scms-core';
import {
  ensureJsonBodyFromMethod,
  validate,
  withAPISubmissionContext,
  sites,
} from '@curvenote/scms-server';

const PutSubmissionTagsBodySchema = z.object({
  tags: z.array(z.string()).max(64),
});

export async function loader() {
  return error405();
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAPISubmissionContext(args, [site.submissions.update]);
  const body = await ensureJsonBodyFromMethod(args.request, ['PUT'], { config: ctx.$config });
  const { tags: labels } = validate(PutSubmissionTagsBodySchema, body);

  const { tags, changes } = await sites.tags.setSubmissionTags({
    siteId: ctx.site.id,
    submissionId: ctx.submission.id,
    userId: ctx.user.id,
    labels,
  });

  for (const change of changes) {
    await ctx.trackEvent(TrackEvent.SUBMISSION_TAGS_CHANGED, {
      submissionId: ctx.submission.id,
      tagId: change.tag.id,
      tagName: change.tag.name,
      action: change.action,
    });
  }
  if (changes.length > 0) {
    await ctx.analytics.flush();
  }

  return Response.json({ submission_tags: tags.map(sites.tags.formatTagRefDTO) });
}
