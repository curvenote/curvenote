/**
 * `POST /v1/jobs/:jobId/token/exchange`: a Cloud Run worker swaps its Google identity
 * token for the job token its job was dispatched with.
 *
 * The grants come from `Job.token_details`, written at dispatch (`dispatchTokenAttributes`), never
 * from the request: the worker may ask for fewer, and a wider request is 403. The job must be
 * QUEUED or RUNNING, of a type the identity's worker rule lists, with an invoker, a token profile,
 * and the `token_version` it was dispatched at (a bump since revokes the exchange, as it revokes
 * every job token). Every identity or job failure is the same bare 401; off is 404.
 *
 * The body carries `nonce`, the random nonce published with this dispatch
 * (`tokenExchangeNonce`); the job stores its SHA-256 in `token_details`. A missing or wrong nonce
 * is the same bare 401, so a message forged with an active job's id (and no nonce) cannot make a
 * listed worker exchange for that job.
 *
 * The job's type must still be dispatched for
 * exchange, `tokenDispatchMode` reading `both` or `exchange` now. Setting the type back to `bearer`
 * (or its format to legacy, or taking its worker rule away) stops the exchange for jobs already
 * dispatched too, so backing a type out of exchange is immediate; those jobs are ended by the stale
 * job reaper or redispatched.
 *
 * What the minted token is bound to: `ver` is the job row's `token_version`, which must equal the
 * `ver` stored at dispatch, so a bump (the reaper, a redispatch, a revocation) refuses both the
 * exchange and every token it minted. Each exchange is a new token chain: `orig_iat` is the
 * exchange's own `iat`, so a renewal chain (at most the profile's `maxTotalSeconds`) starts at the
 * exchange, and a worker that exchanges again starts a fresh one; the job's status and
 * `token_version` are what end its tokens.
 *
 * This route never runs `withContext`: a Google token is not an SCMS credential and must not reach
 * the token decoders or the session fallback. It reads the Authorization header itself. Nothing
 * here logs a token: one line on success (job id, job type, `jti`, the service account) and one on
 * refusal (job id, step, failure).
 */
import type { AuthorizationDetail, JobRegistration } from '@curvenote/scms-core';
import { error401, error403, error405, httpError } from '@curvenote/scms-core/server';
import type { JobStatus } from '@curvenote/scms-db';
import { canonicalDetails, isJobTokenDetails, widerThan } from '../../machine-tokens/details.js';
import { loadMachineTokenKeys } from '../../machine-tokens/keys.server.js';
import { mintJobToken } from '../../machine-tokens/mint.server.js';
import {
  identityKeySourceFor,
  platformIdentityConfig,
  verifyPlatformIdentityToken,
  type IdentityKeySource,
  type PlatformIdentityConfig,
} from '../../machine-tokens/platformIdentity.server.js';
import { ACTIVE_JOB_STATUSES } from '../../machine-tokens/types.js';
import { isInactiveAccount } from '../../inactiveAccount.server.js';
import { readTokenRouteBody } from '../../limits/payload.server.js';
import { enforceRateLimit, type RateLimitStore } from '../../limits/rateLimit.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { profileFor } from '../profiles/registry.js';
import { tokenDispatchMode } from './dispatch.server.js';
import { touchRunningJob } from './touch.server.js';
import { exchangeNonceMatches, readStoredTokenDetails } from './tokenDetails.js';

export type TokenExchangeRow = {
  id: string;
  job_type: string;
  status: JobStatus;
  token_version: number;
  invoked_by_id: string | null;
  invoked_by?: { disabled: boolean; pending: boolean; ready_for_approval: boolean } | null;
  token_details: unknown;
};

export type TokenExchangeDeps = {
  config: AppConfig;
  extensionJobs: JobRegistration[];
  /** Default: `identityKeySourceFor(cfg)` (Google's JWKS, or the config's `testJwks`). */
  keys?: IdentityKeySource;
  /** Default: a Prisma select of the row's fields. */
  findJob?: (jobId: string) => Promise<TokenExchangeRow | null>;
  /** Default: `touchRunningJob` (an exchange counts as activity for the stale job reaper). */
  touch?: (jobId: string) => Promise<void>;
  /** Default: the store `api.jobsApiLimits.rateLimit.store` names. */
  rateLimitStore?: RateLimitStore;
  /** Seconds since the epoch. */
  now?: number;
};

async function dbTokenExchangeRow(jobId: string): Promise<TokenExchangeRow | null> {
  const prisma = await getPrismaClient();
  return prisma.job.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      job_type: true,
      status: true,
      token_version: true,
      invoked_by_id: true,
      invoked_by: { select: { disabled: true, pending: true, ready_for_approval: true } },
      token_details: true,
    },
  }) as Promise<TokenExchangeRow | null>;
}

/** The bearer token of a request without its `Bearer ` prefix, or null. */
function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header || !/^Bearer\s+/i.test(header)) return null;
  const token = header.replace(/^Bearer\s+/i, '').trim();
  return token.length > 0 ? token : null;
}

function logRefused(jobId: string, step: string, failure: string) {
  console.warn('[token-exchange] refused', JSON.stringify({ job_id: jobId, step, failure }));
}

/** Why the job may not be exchanged for by this identity, or null when it may. */
function jobFailure(
  row: TokenExchangeRow | null,
  rule: PlatformIdentityConfig['workers'][number],
  deps: Pick<TokenExchangeDeps, 'config' | 'extensionJobs'>,
): string | null {
  const { extensionJobs } = deps;
  if (!row) return 'job';
  if (!ACTIVE_JOB_STATUSES.includes(row.status)) return 'status';
  if (!rule.jobTypes.includes(row.job_type)) return 'job_type';
  // Only while the type is still dispatched for exchange
  if (tokenDispatchMode(deps.config, row.job_type, extensionJobs) === 'bearer') return 'dispatch';
  if (!row.invoked_by_id) return 'invoker';
  if (!profileFor(row.job_type, extensionJobs)) return 'profile';
  const stored = readStoredTokenDetails(row.token_details);
  if (!stored) return 'token_details';
  if (stored.ver !== row.token_version) return 'ver';
  return null;
}

/**
 * The body `{ nonce, authorization_details? }`: the nonce as sent (checked by the caller) and
 * the requested details (undefined when absent). 400 for a body that is not a JSON object or an
 * `authorization_details` that is not a list of valid job token details, and 413 over
 * `maxBytes.tokenRoutes` whatever the payload limit mode. An empty body has no nonce.
 */
async function exchangeBody(
  request: Request,
  config: AppConfig,
): Promise<{ nonce: unknown; requested: AuthorizationDetail[] | undefined }> {
  const body = await readTokenRouteBody(request, { config, principal: 'workload', enforce: true });
  if (body === undefined) return { nonce: undefined, requested: undefined };
  const details = body.authorization_details;
  if (details !== undefined && !isJobTokenDetails(details)) {
    throw httpError(400, 'authorization_details must be a list of job token details');
  }
  return { nonce: body.nonce, requested: details };
}

async function exchange(
  request: Request,
  jobId: string,
  deps: TokenExchangeDeps,
): Promise<Response> {
  if (request.method !== 'POST') return error405();

  let cfg: PlatformIdentityConfig | null;
  try {
    cfg = platformIdentityConfig(deps.config, {
      hasProfile: (jobType) => !!profileFor(jobType, deps.extensionJobs),
    });
  } catch (error) {
    console.error(
      '[token-exchange] config error',
      JSON.stringify({ job_id: jobId, error: error instanceof Error ? error.message : 'unknown' }),
    );
    return httpError(500, 'Token exchange is misconfigured');
  }
  if (!cfg) return new Response(null, { status: 404 });

  const token = bearerToken(request);
  if (!token) {
    logRefused(jobId, 'identity', 'no_bearer');
    return error401();
  }
  const verified = await verifyPlatformIdentityToken(token, cfg, {
    keys: deps.keys ?? identityKeySourceFor(cfg),
    now: deps.now,
  });
  if (!verified.ok) {
    logRefused(jobId, 'identity', verified.failure);
    return error401();
  }
  const { identity } = verified;

  // Counted by the worker's service account and by the job; either over refuses (429)
  const limitOpts = { store: deps.rateLimitStore, now: deps.now };
  await enforceRateLimit(
    deps.config,
    request,
    'exchangeToken',
    { kind: 'workload', id: identity.sub },
    limitOpts,
  );
  await enforceRateLimit(
    deps.config,
    request,
    'exchangeToken',
    { kind: 'job', id: jobId },
    limitOpts,
  );

  const row = await (deps.findJob ?? dbTokenExchangeRow)(jobId);
  const failure = jobFailure(row, identity.rule, deps);
  if (failure || !row) {
    logRefused(jobId, 'job', failure ?? 'job');
    return error401();
  }
  const stored = readStoredTokenDetails(row.token_details)!;
  const profile = profileFor(row.job_type, deps.extensionJobs)!;

  const { nonce, requested } = await exchangeBody(request, deps.config);
  // The nonce published with this dispatch, compared by its hash in constant time
  if (!exchangeNonceMatches(stored.nonce_sha256, nonce)) {
    logRefused(jobId, 'nonce', nonce === undefined ? 'missing' : 'mismatch');
    return error401();
  }
  // The minted token dies with the owner's account at verify (checkJobRow): refuse the exchange
  // rather than hand the worker a credential that can never authenticate. Checked only after the
  // nonce, so a worker without it cannot tell an inactive owner's job apart from any other.
  if (row.invoked_by && isInactiveAccount(row.invoked_by)) {
    logRefused(jobId, 'job', 'owner');
    return error401();
  }
  if (requested && widerThan(requested, stored.authorization_details).length > 0) {
    logRefused(jobId, 'details', 'wider');
    return error403();
  }

  const keys = await loadMachineTokenKeys(deps.config);
  if (!keys) {
    console.error(
      '[token-exchange] config error',
      JSON.stringify({ job_id: jobId, error: 'api.machineTokens is not configured' }),
    );
    return httpError(500, 'Token exchange is misconfigured');
  }
  // Minted with only the members each type defines, and no duplicates
  const details = canonicalDetails(requested ?? stored.authorization_details);
  const { token: accessToken, claims } = await mintJobToken(
    {
      id: row.id,
      type: row.job_type,
      invokedBy: row.invoked_by_id!,
      tokenVersion: row.token_version,
    },
    { ...profile, details: () => details },
    keys,
    { now: deps.now },
  );
  await (deps.touch ?? touchRunningJob)(jobId);
  console.info(
    '[token-exchange] issued',
    JSON.stringify({
      job_id: row.id,
      job_type: row.job_type,
      jti: claims.jti,
      worker_email: identity.email,
      worker_sub: identity.sub,
    }),
  );
  return Response.json(
    {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: claims.exp - claims.iat,
      issued_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * The whole route: method (405), feature (404), identity (401), rate limit (429), job
 * (401), body (400 / 413), nonce (401), narrowing (403), mint. Returns a Response for every
 * answer and never throws one; an unexpected error is a logged 500 with no detail.
 */
export async function handleTokenExchange(
  request: Request,
  jobId: string,
  deps: TokenExchangeDeps,
): Promise<Response> {
  try {
    return await exchange(request, jobId, deps);
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(
      '[token-exchange] error',
      JSON.stringify({ job_id: jobId, error: error instanceof Error ? error.name : 'unknown' }),
    );
    return httpError(500, 'Token exchange failed');
  }
}
