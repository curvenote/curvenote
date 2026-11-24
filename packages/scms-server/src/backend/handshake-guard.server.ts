import type { Context } from '@curvenote/scms-core';
import { error401 } from '@curvenote/scms-core/server';
import type { SignHandshakeTokenClaims } from './sign.handshake.server.js';

/**
 * Handshake route guard.
 *
 * A job handshake token is honoured only by the route handlers that opt in with
 * `allowJobHandshake`, and on routes bound to a job only when the token's `jobId` and `aud` match
 * that job. `api.handshakeRouteGuard` decides what happens to a request that breaks these rules:
 * `off` lets it through silently (pre-guard behavior), `log` lets it through and writes one
 * `[handshake-route-guard]` warning, `enforce` writes the same warning and refuses it with a 401.
 * A token from the handshake issuer that is not job-shaped is refused and logged in every mode.
 */
export type HandshakeRouteGuardMode = 'off' | 'log' | 'enforce';

export type HandshakeGuardViolation = 'route_not_opted_in' | 'claims_shape' | 'audience_mismatch';

const GUARD_TAG = '[handshake-route-guard]';
const MODES: readonly HandshakeRouteGuardMode[] = ['off', 'log', 'enforce'];

/** Reads api.handshakeRouteGuard; missing or unknown values mean 'log'. */
export function handshakeRouteGuardMode(config: {
  api?: { handshakeRouteGuard?: string };
}): HandshakeRouteGuardMode {
  const value = config?.api?.handshakeRouteGuard;
  return MODES.includes(value as HandshakeRouteGuardMode)
    ? (value as HandshakeRouteGuardMode)
    : 'log';
}

/**
 * True when claims are a job token: string aud, non-empty string jobId, numeric exp, no
 * endpoint_scope.
 */
export function isJobHandshakeClaims(claims: SignHandshakeTokenClaims): boolean {
  return (
    typeof claims?.exp === 'number' &&
    typeof claims.aud === 'string' &&
    typeof claims.jobId === 'string' &&
    claims.jobId.length > 0 &&
    !('endpoint_scope' in claims)
  );
}

type HandshakeGuardDetail = { jobType?: string; jobId?: string; expectedJobType?: string };

/**
 * console.warn('[handshake-route-guard]', { mode, violation, method, path, job_type, job_id,
 * expected_job_type }) with path = URL pathname only. Never the token, the Authorization header or
 * the query string.
 */
function logHandshakeGuardViolation(
  ctx: Context,
  mode: HandshakeRouteGuardMode,
  violation: HandshakeGuardViolation,
  detail: HandshakeGuardDetail,
) {
  console.warn(GUARD_TAG, {
    mode,
    violation,
    method: ctx.request.method,
    path: new URL(ctx.request.url).pathname,
    job_type: detail.jobType,
    job_id: detail.jobId,
    expected_job_type: detail.expectedJobType,
  });
}

/**
 * off: no-op. log: writes the guard warning. enforce: writes the guard warning (mode 'enforce'),
 * then throws error401().
 */
export function reportHandshakeGuardViolation(
  ctx: Context,
  violation: HandshakeGuardViolation,
  detail: HandshakeGuardDetail,
): void {
  const mode = handshakeRouteGuardMode(ctx.$config ?? {});
  if (mode === 'off') return;
  logHandshakeGuardViolation(ctx, mode, violation, detail);
  if (mode === 'enforce') throw error401();
}

/**
 * In every mode, `off` included: writes the guard warning with the current mode, then throws
 * error401().
 */
export function refuseHandshakeGuardViolation(
  ctx: Context,
  violation: HandshakeGuardViolation,
  detail: HandshakeGuardDetail,
): never {
  logHandshakeGuardViolation(ctx, handshakeRouteGuardMode(ctx.$config ?? {}), violation, detail);
  throw error401();
}

/**
 * For bound routes, before the job row is loaded, so a token for one job cannot learn whether
 * another id exists. When ctx.authorized.handshake: claims.jobId !== jobId →
 * error401('Not Authorized for this job id') in every mode. No-op for non-handshake requests.
 */
export function assertHandshakeForJobId(ctx: Context, jobId: string): void {
  if (!ctx.authorized.handshake) return;
  const claims = ctx.claims.handshake as { jobId?: string } | undefined;
  if (!claims || claims.jobId !== jobId) throw error401('Not Authorized for this job id');
}

/** The job ids whose audience mismatch each request has already reported. */
const reportedAudienceMismatches = new WeakMap<Context, Set<string>>();

/**
 * For bound routes, after the job row is loaded. When ctx.authorized.handshake:
 * claims.jobId !== job.id → error401('Not Authorized for this job id') in every mode (today's
 * behavior); claims.audience !== job.job_type → reportHandshakeGuardViolation('audience_mismatch').
 * No-op for non-handshake requests.
 *
 * A request reports a mismatch once: checked again for the same job (PATCH /v1/jobs/:jobId checks
 * it, then `canUpdateJob` does), it writes no second line, and under `enforce` it is refused again.
 */
export function assertHandshakeBoundToJob(
  ctx: Context,
  job: { id: string; job_type: string },
): void {
  if (!ctx.authorized.handshake) return;
  assertHandshakeForJobId(ctx, job.id);
  const claims = ctx.claims.handshake as { audience?: string; jobId?: string };
  if (claims.audience === job.job_type) return;
  const reported = reportedAudienceMismatches.get(ctx) ?? new Set<string>();
  if (reported.has(job.id)) {
    if (handshakeRouteGuardMode(ctx.$config ?? {}) === 'enforce') throw error401();
    return;
  }
  reported.add(job.id);
  reportedAudienceMismatches.set(ctx, reported);
  reportHandshakeGuardViolation(ctx, 'audience_mismatch', {
    jobType: claims.audience,
    jobId: claims.jobId,
    expectedJobType: job.job_type,
  });
}
