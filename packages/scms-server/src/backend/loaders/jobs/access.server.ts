import type { Context } from '@curvenote/scms-core';
import type { JobStatus } from '@curvenote/scms-db';
import {
  coerceToObject,
  error403,
  job as jobScope,
  site as siteScope,
  system,
} from '@curvenote/scms-core/server';
import { authorize } from '../../authz/authorize.js';
import { getPrismaClient } from '../../prisma.server.js';
import {
  carriesJobPrincipal,
  userHasGlobalScope,
  userHasSiteScope,
} from '../../scopes.helpers.server.js';
import { jobOwnerGrants } from '../../authz/principal.server.js';
import { isAuthzShadowOn, shadowCheckAny } from '../../authz/shadow.server.js';
import type { JobPrincipal, Need } from '../../authz/types.js';
import { assertHandshakeBoundToJob } from '../../handshake-guard.server.js';
import { isInactiveAccount } from '../../inactiveAccount.server.js';
import { CLI_TRACKED_JOB_TYPES } from '../../jobs/enqueue/enqueueAndDispatchJob.server.js';

/**
 * Who may read and update a job.
 *
 * A scoped job token may read or update a job only through its own grants (`job:read`
 * / `job:update` on that job), and never falls through to the user rules: it has no user.
 *
 * A job handshake may read and update only its own job, and never falls through to the user rules:
 * on opted-in routes under `off` and `log`, `ctx.user` is the service account, which holds
 * system:admin. A user may read a job they started, any job with `system:jobs:read` on every job,
 * and a job of a site whose submissions they can read; they may update a job they started only when
 * the CLI drives its lifecycle (`CLI_TRACKED_JOB_TYPES`), and any job with `system:jobs:manage` on
 * every job.
 *
 * The admin branch asks `userHasGlobalScope` over jobs: in bypass mode
 * the holder of system:admin, as before. Its scopes are the System → Jobs screen's
 * (`system:jobs:read`, `system:jobs:manage`), not `job:read` / `job:update`: those are
 * role-unholdable, so no ADMIN list can hold them.
 */
export type JobAccessRow = {
  id: string;
  job_type: string;
  invoked_by_id: string | null;
  payload: unknown;
  /** The status and dates, so a caller who may not read the job gets them without its DTO. */
  status: JobStatus;
  date_created: string;
  date_modified: string;
};

export async function dbGetJobForAccess(jobId: string): Promise<JobAccessRow | null> {
  const prisma = await getPrismaClient();
  return prisma.job.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      job_type: true,
      invoked_by_id: true,
      payload: true,
      status: true,
      date_created: true,
      date_modified: true,
    },
  });
}

/**
 * Handshake: true iff its jobId is this job's id; then its aud must be the job type
 * (`assertHandshakeBoundToJob`: 401 under enforce, logged under log).
 */
function handshakeMayAccessJob(ctx: Context, job: JobAccessRow): boolean {
  const claims = ctx.claims.handshake as { jobId?: string } | undefined;
  if (!claims || claims.jobId !== job.id) return false;
  assertHandshakeBoundToJob(ctx, job);
  return true;
}

/**
 * A job token: whether its principal holds `scope` on this job. Undefined when the context has no
 * job token. A context marked as a job token without a principal holds nothing.
 */
function jobTokenMay(ctx: Context, scope: string, job: JobAccessRow): boolean | undefined {
  if (!ctx.authorized.job) return undefined;
  const principal = (ctx as { $jobPrincipal?: JobPrincipal }).$jobPrincipal;
  return !!principal && authorize(principal, scope, { kind: 'job', id: job.id });
}

/**
 * A signed-in user who is not disabled, pending or waiting for approval. None for a context that
 * carries a job principal: its user rules never run for a job token, which its grants
 * decide.
 */
function activeUser(ctx: Context) {
  if (carriesJobPrincipal(ctx)) return undefined;
  const user = ctx.user;
  if (!user || isInactiveAccount(user)) return undefined;
  return user;
}

const siteOfVersionSelect = {
  submission: { select: { site: { select: { id: true, name: true } } } },
} as const;

type JobSite = { id: string; name: string };

/**
 * The sites (id and name) a job belongs to, read from the database: the site of the submission
 * version whose `job_id` is the job (CLI builds), and of the version named by
 * `payload.submission_version_id` (transition jobs). Never `payload.site` or `payload.journal`.
 * `payload.submission_version_id` counts only for a job type the server creates: a user creates
 * the CLI-tracked types over HTTP (`POST /v1/jobs`) and writes their payload.
 */
async function dbGetJobSites(job: JobAccessRow): Promise<JobSite[]> {
  const prisma = await getPrismaClient();
  const sites = new Map<string, JobSite>();
  const add = (site: JobSite | null | undefined) => {
    if (site?.name) sites.set(site.name, { id: site.id, name: site.name });
  };
  const linked = await prisma.submissionVersion.findUnique({
    where: { job_id: job.id },
    select: siteOfVersionSelect,
  });
  add(linked?.submission?.site);
  if (CLI_TRACKED_JOB_TYPES.has(job.job_type)) return [...sites.values()];
  const { submission_version_id } = coerceToObject(job.payload);
  if (typeof submission_version_id === 'string' && submission_version_id.length > 0) {
    const version = await prisma.submissionVersion.findUnique({
      where: { id: submission_version_id },
      select: siteOfVersionSelect,
    });
    add(version?.submission?.site);
  }
  return [...sites.values()];
}

/** The admin branch's needs: the scope on every job (an id of '' meets only an `all` grant). */
const anyJob = (scope: string): Need => ({ scope, resource: { kind: 'job', id: '' } });

/**
 * Job token: its own `job:read` grant on this job, nothing else.
 * Handshake: true iff claims.jobId === job.id (then assertHandshakeBoundToJob for aud).
 * User: false when missing, disabled or pending; true when owner (invoked_by_id), when
 * system:jobs:read on every job (bypass: system:admin), or when site:submissions:read on a site the
 * job belongs to. With the authz shadow
 * on, the same read is shadowed as grants (the handshake branch is not).
 */
export async function canReadJob(ctx: Context, job: JobAccessRow): Promise<boolean> {
  const byToken = jobTokenMay(ctx, jobScope.read, job);
  if (byToken !== undefined) return byToken;
  if (ctx.authorized.handshake) return handshakeMayAccessJob(ctx, job);
  const user = activeUser(ctx);
  if (!user) return false;
  let sites: JobSite[] | undefined;
  const legacy = await (async () => {
    if (job.invoked_by_id && job.invoked_by_id === user.id) return true;
    if (userHasGlobalScope(user, [system.jobs.read], 'job')) return true;
    sites = await dbGetJobSites(job);
    // by site id, as /build and the thumbnail loader decide site access: a raw site scope held
    // through a system or custom role is not a role on this site
    return sites.some((site) => userHasSiteScope(user, siteScope.submissions.read, site.id));
  })();
  if (isAuthzShadowOn(user)) {
    // The same read as grants: job:read on the job (the owner's),
    // site:submissions:read on one of its sites, or system:jobs:read on every job.
    // The answer stays the legacy one.
    const jobSites = sites ?? (await dbGetJobSites(job).catch((): JobSite[] => []));
    shadowCheckAny(
      'canReadJob',
      user,
      () => [
        { scope: jobScope.read, resource: { kind: 'job', id: job.id } },
        ...jobSites.map((site): Need => ({
          scope: siteScope.submissions.read,
          resource: { kind: 'site', id: site.id },
        })),
        anyJob(system.jobs.read),
      ],
      legacy,
      { extra: () => jobOwnerGrants(job, user.id) },
    );
  }
  return legacy;
}

/**
 * Job token: its own `job:update` grant on this job, nothing else.
 * Handshake: as canReadJob. User: false when missing, disabled or pending; true for
 * system:jobs:manage on every job (bypass: system:admin); true for the owner when
 * CLI_TRACKED_JOB_TYPES has job.job_type; false otherwise.
 */
export function canUpdateJob(ctx: Context, job: JobAccessRow): boolean {
  const byToken = jobTokenMay(ctx, jobScope.update, job);
  if (byToken !== undefined) return byToken;
  if (ctx.authorized.handshake) return handshakeMayAccessJob(ctx, job);
  const user = activeUser(ctx);
  if (!user) return false;
  const cliTracked = CLI_TRACKED_JOB_TYPES.has(job.job_type);
  const legacy =
    userHasGlobalScope(user, [system.jobs.manage], 'job') ||
    (!!job.invoked_by_id && job.invoked_by_id === user.id && cliTracked);
  if (isAuthzShadowOn(user)) {
    // job:update on the job, which the owner holds only for a job the CLI drives, or
    // system:jobs:manage on every job
    shadowCheckAny(
      'canUpdateJob',
      user,
      () => [
        { scope: jobScope.update, resource: { kind: 'job', id: job.id } },
        anyJob(system.jobs.manage),
      ],
      legacy,
      { extra: () => (cliTracked ? jobOwnerGrants(job, user.id) : []) },
    );
  }
  return legacy;
}

/**
 * Whether the caller may link the job `jobId` to a submission version it is creating
 * (`SubmissionVersion.job_id`, from the `job_id` that `POST /v1/sites/:site/submissions` and
 * `.../versions` take in their body). `canReadJob` treats that link as proof the job belongs to the
 * version's site, so only the user who started the job may write it, and only for a job the CLI
 * drives (`CLI_TRACKED_JOB_TYPES`: `curvenote submit` links the CLI_CHECK job it has just
 * created). A handshake never may: on these routes it runs as the service account (under `off`
 * and `log`), which starts jobs of its own.
 */
export async function canLinkJobToSubmissionVersion(ctx: Context, jobId: string): Promise<boolean> {
  if (ctx.authorized.handshake || carriesJobPrincipal(ctx)) return false;
  const user = activeUser(ctx);
  if (!user) return false;
  const prisma = await getPrismaClient();
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { invoked_by_id: true, job_type: true },
  });
  return (
    !!job &&
    !!job.invoked_by_id &&
    job.invoked_by_id === user.id &&
    CLI_TRACKED_JOB_TYPES.has(job.job_type)
  );
}

/**
 * Throws 403 unless `canLinkJobToSubmissionVersion`. A job id that does not exist gets the same
 * 403 as another user's job, so the answer says nothing about which ids exist.
 */
export async function assertCanLinkJobToSubmissionVersion(
  ctx: Context,
  jobId: string,
): Promise<void> {
  if (!(await canLinkJobToSubmissionVersion(ctx, jobId))) {
    throw error403('job_id must be a CLI job you started');
  }
}
