/**
 * Job tokens on the request: the helpers routes use once `withContext` has verified a
 * scoped job token, the wrapper for the routes a worker calls, the verifier for a route that never
 * runs `withContext`, and token renewal.
 *
 * A job token never sets a user. What it may do is its principal's grants, checked with the one
 * `decide` on the resource the URL names. Every failure to verify is a bare 401, and a
 * verified token without the grant a bare 403. Nothing here logs a token: a log line carries the
 * failure, the URL pathname, the job id, the job type and `jti`.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { error401, error403, httpError } from '@curvenote/scms-core/server';
import type { AuthorizationDetail, JobRegistration, JobTokenClaims } from '@curvenote/scms-core';
import { decide } from './authz/authorize.js';
import type { Grant, JobPrincipal, ResourceRef } from './authz/types.js';
import type { Context, SecureContext } from './context.server.js';
import { withAPISecureContext, withContext } from './context.server.js';
import { loadMachineTokenKeys } from './machine-tokens/keys.server.js';
import { peekTokenType, verifyJobToken } from './machine-tokens/verify.server.js';
import { renewJobToken } from './machine-tokens/renew.server.js';
import { profileFor } from './jobs/profiles/registry.js';
import { dbJobTokenLookup } from './jobs/profiles/tokenVersion.server.js';
import { jobReaperConfig } from './jobs/reaper/config.js';
import { touchRunningJob } from './jobs/tokenExchange/touch.server.js';
import { readTokenRouteBody } from './limits/payload.server.js';
import { enforceRateLimit } from './limits/rateLimit.server.js';
import { getConfig } from '../app-config.server.js';

/** A context for a worker route: a user's (as `withAPISecureContext`), or a job token's with no user. */
export type WorkerContext =
  SecureContext | (Context & { authorized: { job: true }; $jobPrincipal: JobPrincipal });

/** The bearer token of a request without its `Bearer ` prefix, or null. */
function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const token = header.replace(/^Bearer\s+/i, '').trim();
  return token.length > 0 ? token : null;
}

/** One `[job-token] <event>` line: the failure or the jti, the job, and the pathname. */
function logJobToken(event: string, request: Request, detail: Record<string, unknown>) {
  console.warn(
    `[job-token] ${event}`,
    JSON.stringify({ ...detail, path: new URL(request.url).pathname }),
  );
}

/**
 * For the routes a worker calls. A job token → `withContext` with the job token opt-in: a context
 * with no user, or a bare 401. Anything else → exactly `withAPISecureContext`.
 */
export async function withAPIWorkerContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  opts: {
    allowJobHandshake?: boolean;
    allowJobToken: true;
    extensionJobs?: JobRegistration[];
  },
): Promise<WorkerContext> {
  const token = bearerToken(args.request);
  if (token && peekTokenType(token) === 'job') {
    const ctx = await withContext(args, {
      allowJobToken: true,
      extensionJobs: opts.extensionJobs,
    });
    return ctx as WorkerContext;
  }
  return withAPISecureContext(args, { allowJobHandshake: opts.allowJobHandshake });
}

/** Whether the context's credential is a verified job token. */
export function isJobTokenContext(ctx: Context): boolean {
  return ctx.authorized.job && !!ctx.$jobPrincipal;
}

/**
 * A bare 403 unless the context's job token holds `scope` on `resource`; the deciding grant when it
 * does. A no-op (undefined) when the context has no job token: the caller's other checks decide.
 */
export function requireJobGrant(
  ctx: Context,
  scope: string,
  resource: ResourceRef,
): Grant | undefined {
  if (!ctx.authorized.job) return undefined;
  if (!ctx.$jobPrincipal) throw error403();
  const decision = decide(ctx.$jobPrincipal, scope, resource);
  if (!decision.allowed) throw error403();
  return decision.grant;
}

/** The authorization details of the context's job token ([] when it has none). */
export function jobTokenDetails(ctx: Context): AuthorizationDetail[] {
  return ctx.$jobTokenClaims?.authorization_details ?? [];
}

/**
 * The hashstore namespace a request stages uploads in: `jobs/<jobId>` for a job
 * token, else the user's id (for a legacy job handshake, the service account's). 401
 * when there is neither.
 */
export function stageNamespace(ctx: Context): string {
  if (ctx.authorized.job && ctx.$jobPrincipal) return `jobs/${ctx.$jobPrincipal.jobId}`;
  if (ctx.user?.id) return ctx.user.id;
  throw error401();
}

/**
 * For a route that never runs `withContext`. Verifies the request's bearer as a job token: a bare
 * 401 on any failure, and when `opts.jobType` is given and the token's job type differs.
 */
export async function verifyJobTokenFromRequest(
  request: Request,
  opts: { jobType?: string } = {},
): Promise<{ principal: JobPrincipal; claims: JobTokenClaims }> {
  const refuse = (failure: string) => {
    logJobToken('refused', request, { failure });
    return error401();
  };
  const token = bearerToken(request);
  if (!token || peekTokenType(token) !== 'job') throw refuse('not_a_job_token');
  let keys;
  try {
    keys = await loadMachineTokenKeys(await getConfig());
  } catch {
    throw refuse('config');
  }
  if (!keys) throw refuse('not_configured');
  const result = await verifyJobToken(token, keys, { jobs: dbJobTokenLookup() });
  if (!result.ok) throw refuse(result.failure);
  if (opts.jobType !== undefined && result.principal.jobType !== opts.jobType) {
    throw refuse('job_type');
  }
  return { principal: result.principal, claims: result.claims };
}

/**
 * The requested authorization details: undefined for an empty body or `{}`; 400 for a body that is
 * not that. Read through `readTokenRouteBody`, capped at
 * `api.jobsApiLimits.payload.maxBytes.tokenRoutes` (413) whatever the payload limit mode. Called
 * only once the held token verified.
 */
async function requestedDetails(
  request: Request,
  config: AppConfig,
): Promise<AuthorizationDetail[] | undefined> {
  const body = await readTokenRouteBody(request, { config, principal: 'job', enforce: true });
  if (body === undefined) return undefined;
  const details = body.authorization_details;
  if (details === undefined) return undefined;
  if (!Array.isArray(details)) throw httpError(400, 'authorization_details must be a list');
  return details as AuthorizationDetail[];
}

/** Whether `api.jobReaper.mode` is `dry-run` or `on`. An invalid block reads as off here. */
async function reaperCountsActivity(): Promise<boolean> {
  try {
    return jobReaperConfig(await getConfig()).mode !== 'off';
  } catch {
    return false;
  }
}

/**
 * Reaper activity: a successful request by a job's own token or
 * legacy handshake (an upload stage or commit, a files or contains write) counts as that job's
 * activity while `api.jobReaper.mode` is not off, so the stale job reaper does not take a worker
 * that only uploads for dead. Off (the default) writes nothing. Never throws.
 */
export async function countJobActivity(ctx: Context): Promise<void> {
  const jobId = ctx.authorized.job
    ? ctx.$jobPrincipal?.jobId
    : ctx.authorized.handshake
      ? ctx.$handshakeClaims?.jobId
      : undefined;
  if (typeof jobId !== 'string' || jobId.length === 0) return;
  if (await reaperCountsActivity()) await touchRunningJob(jobId);
}

/** The `jti` of a token already verified (renewal verified it), for the log line. */
function jtiOf(token: string): string | undefined {
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return typeof claims.jti === 'string' ? claims.jti : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `POST /v1/jobs/:jobId/token`: renews the bearer job token (`renewJobToken`, with the job type's
 * profile from core and `extensionJobs`). Body optional: `{ authorization_details? }` (empty = the
 * same grants), read only after the held token verified and capped at 16 KiB (413). Every failure
 * is a bare 401 but a wider request (403) and a token for another job (403, once the token
 * verified). 200 `{ token, expires_at }` with `Cache-Control: no-store`.
 */
export async function renewJobTokenForRequest(
  request: Request,
  jobId: string,
  extensionJobs: JobRegistration[],
): Promise<Response> {
  const refuse = (failure: string) => {
    logJobToken('renewal refused', request, { failure });
    return failure === 'narrower' || failure === 'other_job' ? error403() : error401();
  };
  const held = bearerToken(request);
  if (!held || peekTokenType(held) !== 'job') throw refuse('not_a_job_token');
  let keys;
  let config: AppConfig;
  try {
    config = await getConfig();
    keys = await loadMachineTokenKeys(config);
  } catch {
    throw refuse('config');
  }
  if (!keys) throw refuse('not_configured');
  // The body is read only once the held token, its job row and its profile
  // verified, and the token is for this job; any earlier failure never reads it
  const result = await renewJobToken(
    held,
    async (claims) => {
      if (claims.act.sub !== `job:${jobId}`) throw refuse('other_job');
      return requestedDetails(request, config);
    },
    keys,
    {
      jobs: dbJobTokenLookup(),
      profile: (jobType) => profileFor(jobType, extensionJobs),
    },
  );
  if (!result.ok || !result.token) throw refuse(result.ok ? 'no_token' : result.failure);
  if (result.claims.act.sub !== `job:${jobId}`) throw refuse('other_job');
  // Counted by its job once the token verified; 429 in enforce (off by default)
  await enforceRateLimit(config, request, 'renewToken', {
    kind: 'job',
    id: result.principal.jobId,
  });
  logJobToken('renewed', request, {
    job_id: result.principal.jobId,
    job_type: result.principal.jobType,
    jti: result.claims.jti,
    previous_jti: jtiOf(held),
  });
  // While the stale job reaper is not off, a renewal is activity
  if (await reaperCountsActivity()) await touchRunningJob(result.principal.jobId);
  return Response.json(
    { token: result.token, expires_at: result.claims.exp },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
