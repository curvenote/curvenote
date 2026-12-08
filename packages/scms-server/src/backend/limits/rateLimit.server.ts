/**
 * Rate limits on the jobs API: each principal may call a route group a configured
 * number of times per fixed window, counted in a store every SCMS instance shares. Vercel functions
 * keep memory per instance, so production counts in Postgres (`RateLimitCounter`, an UNLOGGED
 * table, one upsert per counted request); the memory store is for tests and local runs.
 *
 * `off` (the default) touches no store. `log` counts and reports what `enforce` would refuse.
 * `enforce` answers 429 with `Retry-After` (the documented `{ status, message }` shape).
 * Unauthenticated requests are not counted. A store error lets the request through (fail open)
 * with one error line a minute per process. Reports name the group and principal kind, never an id.
 */
import { httpError } from '@curvenote/scms-core/server';
import { rateLimits, type RateLimitGroup, type RateLimitKind } from './config.js';
import {
  MemoryRateLimitStore,
  postgresRateLimitStore,
  type RateLimitStore,
} from './rateLimitStore.server.js';
import { limitRoute, reportLimit } from './report.server.js';

export {
  MemoryRateLimitStore,
  postgresRateLimitStore,
  type RateLimitStore,
} from './rateLimitStore.server.js';

export type RateLimitSubject = { kind: RateLimitKind; id: string };

let memoryStore: MemoryRateLimitStore | undefined;
let postgresStore: RateLimitStore | undefined;
let lastStoreError = 0;

/** The store `api.jobsApiLimits.rateLimit.store` names, one per process. */
function storeFor(config: AppConfig): RateLimitStore {
  if (rateLimits(config).store === 'memory') {
    memoryStore ??= new MemoryRateLimitStore();
    return memoryStore;
  }
  postgresStore ??= postgresRateLimitStore();
  return postgresStore;
}

/** Tests only: a fresh memory store and error throttle. */
export function resetRateLimitState(): void {
  memoryStore = undefined;
  postgresStore = undefined;
  lastStoreError = 0;
}

export type RateLimitDecision = {
  allowed: boolean;
  count: number;
  limit: number;
  retryAfterSeconds: number;
};

/**
 * Fixed window: windowStart = floor(now / windowSeconds) * windowSeconds; key
 * `${group}:${kind}:${id}`. No limit for the subject's kind in this group → allowed, nothing
 * counted. A store error → allowed (fail open), one error line per minute per process. `now` is in
 * seconds.
 */
export async function checkRateLimit(
  config: AppConfig,
  group: RateLimitGroup,
  subject: RateLimitSubject,
  opts: { store?: RateLimitStore; now?: number } = {},
): Promise<RateLimitDecision> {
  const settings = rateLimits(config);
  const limit = settings.limits[group]?.[subject.kind];
  if (limit === undefined) {
    return { allowed: true, count: 0, limit: Infinity, retryAfterSeconds: 0 };
  }
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const { windowSeconds } = settings;
  const windowStart = Math.floor(now / windowSeconds) * windowSeconds;
  const retryAfterSeconds = Math.max(1, windowStart + windowSeconds - now);
  let count: number;
  try {
    count = await (opts.store ?? storeFor(config)).hit(
      `${group}:${subject.kind}:${subject.id}`,
      windowStart,
      windowSeconds,
    );
  } catch (error) {
    const at = Date.now();
    if (at - lastStoreError >= 60_000) {
      lastStoreError = at;
      console.error('[jobs-api-limits] rate limit store failed; allowing', {
        group,
        error: error instanceof Error ? error.name : 'unknown',
      });
    }
    return { allowed: true, count: 0, limit, retryAfterSeconds: 0 };
  }
  return { allowed: count <= limit, count, limit, retryAfterSeconds };
}

/**
 * off: returns at once, no store call. A null subject (unauthenticated) is not counted. log:
 * counts, reports when over, never refuses. enforce: over the limit → reports, then throws
 * `httpError(429, 'Too Many Requests')` with `Retry-After` (seconds left in the window).
 */
export async function enforceRateLimit(
  config: AppConfig,
  request: Request,
  group: RateLimitGroup,
  subject: RateLimitSubject | null,
  opts: { store?: RateLimitStore; now?: number } = {},
): Promise<void> {
  const { mode } = rateLimits(config);
  if (mode === 'off' || !subject) return;
  const decision = await checkRateLimit(config, group, subject, opts);
  if (decision.allowed) return;
  reportLimit({
    limit: 'rate',
    mode,
    route: limitRoute(request),
    group,
    principal: subject.kind,
    observed: decision.count,
    max: decision.limit,
  });
  if (mode === 'enforce') {
    throw httpError(429, 'Too Many Requests', undefined, {
      headers: { 'Retry-After': String(decision.retryAfterSeconds) },
    });
  }
}

/**
 * Who a route's request is counted as: a legacy handshake → its `jobId` claim (never the service
 * account every worker shares; a handshake with no job id is not counted); a job token → its job;
 * a user → their id; anything else → null (not counted).
 */
export function rateLimitSubject(ctx: {
  authorized: { handshake: boolean; job?: boolean };
  $handshakeClaims?: { jobId?: string };
  $jobPrincipal?: { jobId: string };
  user?: { id: string };
}): RateLimitSubject | null {
  if (ctx.authorized.handshake) {
    const jobId = ctx.$handshakeClaims?.jobId;
    return typeof jobId === 'string' && jobId.length > 0 ? { kind: 'job', id: jobId } : null;
  }
  if (ctx.authorized.job) {
    const jobId = ctx.$jobPrincipal?.jobId;
    return jobId ? { kind: 'job', id: jobId } : null;
  }
  if (ctx.user?.id) return { kind: 'user', id: ctx.user.id };
  return null;
}
