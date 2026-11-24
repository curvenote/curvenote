import type { ClientExtension } from '@curvenote/scms-core';
import { error401, error404, work } from '@curvenote/scms-core/server';
import type { Context } from '../../../context.server.js';
import { SiteContext } from '../../../context.site.server.js';
import { requireWorkScope } from '../../../scopes.require.server.js';
import { dbGetSubmission, formatSubmissionDTO } from '../../sites/submissions/get.server.js';

export default async function (
  ctx: Context,
  extensions: ClientExtension[],
  submissionId: string | undefined,
) {
  if (!ctx.user) throw error401();
  if (!submissionId) throw error404();

  const submission = await dbGetSubmission({
    id: submissionId,
    work: {
      work_users: {
        some: {
          user_id: ctx.user.id,
        },
      },
    },
  });

  if (!submission) throw error404();
  // work:read, which every work role holds, as the membership query
  // above already requires; it replaces a work:submissions:read check whose answer was ignored
  requireWorkScope(ctx.user, work.id.read, submission.work_id, { deny: 404 });
  const siteCtx = new SiteContext(ctx, submission.site);
  return formatSubmissionDTO(siteCtx, submission, extensions);
}
