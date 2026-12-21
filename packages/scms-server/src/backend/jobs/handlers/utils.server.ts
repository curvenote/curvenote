import { JobStatus } from '@curvenote/scms-db';
import { dbUpdateJob } from './db.server.js';
import { error401, httpError, site } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../prisma.server.js';
import type { Context } from '../../context.server.js';
import type { UserWithRolesDBO } from '../../db.types.js';
import { userHasScopes } from '../../scopes.helpers.server.js';
import { inactiveAccountState } from '../../inactiveAccount.server.js';

export async function updateCdnOnWorkVersion(
  submission_version_id: string,
  newCdn: string,
  jobId: string,
  results: Record<string, any>,
) {
  try {
    const prisma = await getPrismaClient();
    const timestamp = new Date().toISOString();
    const wv = await prisma.submissionVersion.update({
      where: {
        id: submission_version_id,
      },
      data: {
        date_modified: timestamp,
        work_version: {
          update: {
            date_modified: timestamp,
            cdn: newCdn,
          },
        },
      },
      select: { id: true },
    });
    if (!wv) throw Error('Work Version not updated');
    results = { ...results, work_version_updated: true, cdn: newCdn };
    await dbUpdateJob(jobId, {
      status: JobStatus.RUNNING,
      message: 'Files transferred to new location',
      results,
    });
  } catch (error) {
    const message = 'Error updating work version';
    console.log(message, error);
    await dbUpdateJob(jobId, {
      status: JobStatus.FAILED,
      message,
      results,
    });
    throw httpError(422, message, { message, error, submission_version_id });
  }

  return results;
}

// Validates site.submissions.update + site.publishing for the submission's site.
// Call at enqueue (validateEnqueuePublishingScopes) with the invoking user.
// Handlers call validateSitePublishingScopes for legacy invoke / direct handler paths, and for
// queued runs under inProcess: recheck. `explain` names the missing scopes in the 401's message
// (the job's failure message), for a run-time re-check.
export async function assertSitePublishingScopesForUser(
  user: UserWithRolesDBO | null | undefined,
  submission_version_id: string,
  opts: { explain?: boolean } = {},
) {
  const prisma = await getPrismaClient();
  const sv = await prisma.submissionVersion.findFirst({
    where: { id: submission_version_id },
    select: {
      id: true,
      submission: {
        select: {
          site: { select: { name: true } },
        },
      },
    },
  });
  if (!sv) throw httpError(404, 'Submission version not found');
  const siteName = sv.submission.site.name;
  const required = [site.submissions.update, site.publishing];
  const hasScopes = userHasScopes(user, required, siteName);
  if (!hasScopes) {
    console.warn('[validateSitePublishingScopes] denied', {
      submission_version_id,
      site: siteName,
      user_id: user?.id ?? null,
      required_scopes: required,
    });
    if (!opts.explain) throw error401();
    const missing = required.filter((scope) => !userHasScopes(user, [scope], siteName));
    throw error401(
      `The invoking user no longer holds ${missing.join(' and ')} on site ${siteName}`,
    );
  }
}

export async function validateSitePublishingScopes(ctx: Context, submission_version_id: string) {
  // inProcess: recheck: a queued run re-checks the invoking user's scopes now, not only
  // at enqueue. No invoker, or a disabled, pending or not-yet-approved one, means no one to act
  // for: the job fails.
  if (ctx.$queueJob) {
    if (!ctx.user) {
      console.warn('[validateSitePublishingScopes] denied — queued job has no invoking user', {
        submission_version_id,
        job_id: ctx.$queueJob.jobId,
      });
      throw error401('A publishing job needs an invoking user');
    }
    // A disabled, pending or not-yet-approved account acts for no one, whatever site roles it
    // still holds
    const state = inactiveAccountState(ctx.user);
    if (state) {
      console.warn('[validateSitePublishingScopes] denied — invoking user is inactive', {
        submission_version_id,
        job_id: ctx.$queueJob.jobId,
        user_id: ctx.user.id,
        state,
      });
      throw error401(`The invoking user's account is ${state}`);
    }
    await assertSitePublishingScopesForUser(ctx.user, submission_version_id, { explain: true });
    return;
  }

  // inProcess: legacy — async queue: scopes were checked at enqueue; handshake only binds
  // job_id + job_type.
  if (ctx.authorized.handshake) {
    console.log('[validateSitePublishingScopes] skip — enqueue-time auth + handshake binding', {
      submission_version_id,
      job_id: ctx.$handshakeClaims?.jobId,
    });
    return;
  }

  await assertSitePublishingScopesForUser(ctx.user, submission_version_id);
}
