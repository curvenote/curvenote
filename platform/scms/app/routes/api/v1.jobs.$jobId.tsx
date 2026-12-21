import type { Route } from './+types/v1.jobs.$jobId';
import { z } from 'zod';
import {
  checkMessageLength,
  enforceRateLimit,
  rateLimitSubject,
  readLimitedJsonBody,
  withContext,
  jobs,
  registerExtensionJobs,
  validate,
  assertHandshakeBoundToJob,
  assertHandshakeForJobId,
  requireJobGrant,
  isInactiveAccount,
} from '@curvenote/scms-server';
import { extensions } from '../../extensions/server';
import { error401, error403, error404, httpError, job as jobScopes } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';

/** No one may update a job in these statuses. */
const FINAL_JOB_STATUSES: ReadonlySet<JobStatus> = new Set([
  JobStatus.COMPLETED,
  JobStatus.FAILED,
  JobStatus.CANCELLED,
]);

/** The only statuses in which a job's own handshake or job token may update it. */
const HANDSHAKE_UPDATABLE_JOB_STATUSES: ReadonlySet<JobStatus> = new Set([
  JobStatus.QUEUED,
  JobStatus.RUNNING,
]);

const UpdateJobPatchBodySchema = z.object({
  status: z.nativeEnum(JobStatus, {
    error: () => `status must be ${Object.values(JobStatus).join(', ')}`,
  }),
  message: z
    .string({
      error: (issue) => (issue.code === 'invalid_type' ? `message must be a string` : undefined),
    })
    .optional(),
  results: z
    .record(z.string().min(0), z.any(), {
      error: (issue) => (issue.code === 'invalid_type' ? 'an object is required' : undefined),
    })
    .optional(),
});

/**
 * A signed-in user who is disabled, pending or not yet approved. Refused with 401 before the job
 * is looked up, so the answer is the same whether or not the id exists. A handshake's user is the
 * service account.
 */
function isInactiveUser(ctx: { authorized: { handshake: boolean }; user?: unknown }) {
  const user = ctx.user as Parameters<typeof isInactiveAccount>[0] | undefined;
  return !ctx.authorized.handshake && !!user && isInactiveAccount(user);
}

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withContext(args, { allowJobHandshake: true });
  const { jobId } = args.params;
  if (!jobId) throw httpError(400, 'Missing jobId');
  // Refused before the lookup, so an anonymous caller or a token for another job learns nothing
  // about whether this id exists
  if (!ctx.user && !ctx.authorized.handshake) throw error401();
  if (isInactiveUser(ctx)) throw error401();
  assertHandshakeForJobId(ctx, jobId);

  const job = await jobs.dbGetJobForAccess(jobId);
  if (!job) throw error404();
  if (!(await jobs.canReadJob(ctx, job))) {
    throw ctx.authorized.handshake ? error401() : error403();
  }

  const dto = await jobs.get(ctx, jobId);
  return Response.json(dto);
}

export async function action(args: Route.ActionArgs) {
  const extensionJobs = registerExtensionJobs(extensions);
  // A scoped job token is a credential here (no user); GET does not opt in
  const ctx = await withContext(args, {
    allowJobHandshake: true,
    allowJobToken: true,
    extensionJobs,
  });
  const { jobId } = args.params;

  if (!jobId) throw httpError(400, 'Missing jobId');
  const byWorker = ctx.authorized.handshake || ctx.authorized.job;
  if (!byWorker && !ctx.authorized.curvenote) throw error401('Unauthorized');
  if (isInactiveUser(ctx)) throw error401('Unauthorized');
  // A job token must hold job:update on this job, decided before any lookup, so the 403 is the same
  // whether or not the id exists
  requireJobGrant(ctx, jobScopes.update, { kind: 'job', id: jobId });
  // SECURED with handshake token: its jobId must be this job's id, checked before the load so a
  // token for one job cannot learn whether another id exists
  assertHandshakeForJobId(ctx, jobId);
  // Counted before the job is loaded, by the token's job or the user; a handshake for
  // another job was refused above and is not counted (429 in enforce, off by default)
  await enforceRateLimit(ctx.$config, args.request, 'updateJob', rateLimitSubject(ctx));

  if (ctx.authorized.handshake) {
    // A handshake for this job id: the job is loaded (404 if it does not exist), then the token's
    // aud is checked against the job's type. Tests pin this order.
    assertHandshakeBoundToJob(ctx, await jobs.get(ctx, jobId));
  }

  // Who may update the job, and its status, come from the access row: nothing else is read for a
  // caller who may not update it
  const job = await jobs.dbGetJobForAccess(jobId);
  if (!job) throw error404();
  if (!jobs.canUpdateJob(ctx, job)) {
    throw ctx.authorized.handshake ? error401() : error403();
  }

  // A job's own handshake or job token may move it only while it is queued or running: a SCHEDULED
  // or BLOCKED job has not been dispatched to it yet, and completing one would release its
  // dependents
  if (
    FINAL_JOB_STATUSES.has(job.status) ||
    (byWorker && !HANDSHAKE_UPDATABLE_JOB_STATUSES.has(job.status))
  ) {
    const statusText = `Cannot update ${job.status} job`;
    throw httpError(400, statusText);
  }

  // Read only after the access checks; capped by api.jobsApiLimits.payload
  const principal = byWorker ? 'job' : 'user';
  const body = await readLimitedJsonBody(args.request, {
    methods: ['PATCH'],
    group: 'updateJob',
    config: ctx.$config,
    principal,
  });
  const data = validate(UpdateJobPatchBodySchema, body);
  checkMessageLength(data.message, { config: ctx.$config, route: args.request, principal });
  // The same status rules again, in the UPDATE itself: a job that turned final (or, for a
  // handshake or job token, left QUEUED and RUNNING) since the check above is not written (400).
  // A job token's context has no user: onJobPatch hooks get it as it is
  const dto = await jobs.update(ctx, jobId, data, extensionJobs, {
    notIn: [...FINAL_JOB_STATUSES],
    in: byWorker ? [...HANDSHAKE_UPDATABLE_JOB_STATUSES] : undefined,
  });

  return Response.json(dto);
}
