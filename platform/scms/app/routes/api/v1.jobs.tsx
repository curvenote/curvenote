import type { Route } from './+types/v1.jobs';
import { z } from 'zod';
import type { ClientExtension, ServerExtension } from '@curvenote/scms-core';
import { error401, error403, error405, httpError, KnownJobTypes } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import {
  CLI_TRACKED_JOB_TYPES,
  enforceRateLimit,
  isInactiveAccount,
  rateLimitSubject,
  readLimitedJsonBody,
  withContext,
  validate,
  registerExtensionJobs,
  enqueueAndDispatchJob,
  jobCreateScope,
  requireScopes,
} from '@curvenote/scms-server';
import { uuidv7 } from 'uuidv7';
import { extensions } from '../../extensions/server';

/**
 * The only job types POST /v1/jobs creates: `curvenote submit` creates CLI_CHECK. Every other type
 * (PUBLISH and UNPUBLISH from transitions, CONVERTER_TASK from work routes, extension and cron
 * types) is created in-process with enqueueAndDispatchJob, never over HTTP.
 * Derived from CLI_TRACKED_JOB_TYPES, the jobs whose lifecycle the CLI drives, so the route never
 * creates a job its owner may not then update, and the job access rules can tell which types a
 * user creates.
 */
const HTTP_CREATABLE_JOB_TYPES: ReadonlySet<string> = new Set(CLI_TRACKED_JOB_TYPES);

async function getJobTypes(exts: ServerExtension[]): Promise<readonly string[]> {
  const coreJobTypes = [
    KnownJobTypes.CHECK,
    KnownJobTypes.CLI_CHECK,
    KnownJobTypes.PUBLISH,
    KnownJobTypes.UNPUBLISH,
    KnownJobTypes.CONVERTER_TASK,
  ];
  const extensionJobTypes = registerExtensionJobs(exts).map((job) => job.jobType);
  return [...coreJobTypes, ...extensionJobTypes] as const;
}

async function createJobPostBodySchema(exts: ClientExtension[]) {
  const JOB_TYPES = await getJobTypes(exts);
  return z
    .object({
      id: z.uuid().optional(),
      job_type: z
        .enum(JOB_TYPES as [string, ...string[]], {
          error: () => `job_type must be ${JOB_TYPES.join(', ')} (case sensitive)`,
        })
        .default('CHECK'),
      payload: z.record(z.string().min(0), z.any(), {
        error: (issue) => (issue.input === undefined ? 'a payload object is required' : undefined),
      }),
      results: z
        .record(z.string().min(0), z.any(), {
          error: (issue) =>
            issue.code === 'invalid_type' ? 'results must be an object' : undefined,
        })
        .optional(),
      // Accepted by the schema only so a disallowed job_type is answered 403 first; the action
      // refuses both (400): a CLI_CHECK job writes no work Activity from the caller's say-so
      activity_type: z.string().optional(),
      activity_data: z.record(z.string().min(0), z.any()).optional(),
    })
    .strict();
}

function rejectLegacyFollowOn(body: unknown): void {
  if (body != null && typeof body === 'object' && 'follow_on' in body) {
    throw httpError(
      400,
      'follow_on is no longer supported on POST /v1/jobs. Configure job chains server-side via enqueueAndDispatchJob({ dependents: [...] }).',
    );
  }
}

// extend vercel timeout to maximum 10 minutes
export const config = {
  maxDuration: 300,
};

export async function loader() {
  throw error405();
}

/**
 * Create a CLI_CHECK job for the signed-in, active user.
 *
 * A job handshake (the service account under `off`/`log`) never creates a job. Any other type is
 * 403, for every user, system admins included. A caller-chosen `id` that already exists is a 409
 * before anything is inserted or dispatched. The CLI drives the job with PATCH; nothing is queued.
 * An allowed type also needs `job:create:<type>`, which USER and SERVICE hold.
 */
export async function action(args: Route.ActionArgs) {
  const ctx = await withContext(args);
  if (ctx.authorized.handshake) throw error403('Job tokens cannot create jobs');
  if (!ctx.user) throw error401('Unauthorized - jobs must be created on behalf of a user');
  if (isInactiveAccount(ctx.user)) throw error401('Unauthorized');
  // Counted by user once the caller is known; 429 in enforce (off by default)
  await enforceRateLimit(ctx.$config, args.request, 'createJob', rateLimitSubject(ctx));
  // Read only after the caller is known; capped by api.jobsApiLimits.payload
  const body = await readLimitedJsonBody(args.request, {
    methods: ['POST'],
    group: 'createJob',
    config: ctx.$config,
    principal: 'user',
  });
  rejectLegacyFollowOn(body);
  const schema = await createJobPostBodySchema(extensions);
  const { id, job_type, payload, results, activity_type, activity_data } = validate(schema, body);
  if (!HTTP_CREATABLE_JOB_TYPES.has(job_type)) {
    throw error403(
      `${job_type} jobs cannot be created over the API; only ${[...HTTP_CREATABLE_JOB_TYPES].join(', ')} jobs can`,
    );
  }
  // job:create:cli-check, held by USER and SERVICE (a system admin by the bypass)
  requireScopes(ctx.user, [jobCreateScope(job_type)]);
  if (activity_type !== undefined || activity_data !== undefined) {
    throw httpError(400, 'activity_type and activity_data cannot be set over the API');
  }

  const jobId = id ?? uuidv7();
  const result = await enqueueAndDispatchJob({
    job_id: jobId,
    job_type,
    payload,
    invoked_by_id: ctx.user.id,
    results,
    onExistingId: 'reject',
  });

  // A CLI-tracked job is inserted QUEUED and never dispatched; the CLI drives it with PATCH
  return Response.json(
    {
      id: result.job_id,
      job_id: result.job_id,
      job_type: result.job_type,
      status: JobStatus.QUEUED,
      results: results ?? undefined,
      dependent_job_ids: result.dependent_job_ids,
    },
    { status: 201 },
  );
}
