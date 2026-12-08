/**
 * `api.jobsApiLimits`: payload limits on the jobs API. Every limit defaults to `off`,
 * so nothing changes until a deployment sets a mode; `log` records what `enforce` would refuse.
 */
export type LimitMode = 'off' | 'log' | 'enforce';
export type PayloadLimitGroup =
  'createJob' | 'updateJob' | 'tokenRoutes' | 'createWork' | 'jsonBody';
export type PayloadLimits = {
  mode: LimitMode;
  maxBytes: Record<PayloadLimitGroup, number>;
  maxDepth: number;
  maxMessageChars: number;
};

export const DEFAULT_PAYLOAD_LIMITS: Readonly<PayloadLimits> = Object.freeze({
  mode: 'off',
  maxBytes: Object.freeze({
    /** 256 KiB, POST /v1/jobs */
    createJob: 262_144,
    /** 1 MiB, PATCH /v1/jobs/:jobId */
    updateJob: 1_048_576,
    /** 16 KiB, job token renewal and exchange */
    tokenRoutes: 16_384,
    /** 4 MiB, POST /v1/works and POST /v1/works/:workId/versions */
    createWork: 4_194_304,
    /** 4 MiB, every other non-jobs JSON body (`ensureJsonBodyFromMethod`, the ETL routes) */
    jsonBody: 4_194_304,
  }),
  maxDepth: 32,
  maxMessageChars: 4096,
}) as Readonly<PayloadLimits>;

function positiveInteger(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** `api.jobsApiLimits.payload`. Missing or unknown values read as the schema defaults; mode off. */
export function payloadLimits(config: AppConfig | undefined): PayloadLimits {
  const api = record((config as { api?: unknown } | undefined)?.api);
  const payload = record(record(api.jobsApiLimits).payload);
  const mode: LimitMode =
    payload.mode === 'log' || payload.mode === 'enforce' ? payload.mode : 'off';
  const maxBytes = record(payload.maxBytes);
  const defaults = DEFAULT_PAYLOAD_LIMITS.maxBytes;
  return {
    mode,
    maxBytes: {
      createJob: positiveInteger(maxBytes.createJob, defaults.createJob),
      updateJob: positiveInteger(maxBytes.updateJob, defaults.updateJob),
      tokenRoutes: positiveInteger(maxBytes.tokenRoutes, defaults.tokenRoutes),
      createWork: positiveInteger(maxBytes.createWork, defaults.createWork),
      jsonBody: positiveInteger(maxBytes.jsonBody, defaults.jsonBody),
    },
    maxDepth: positiveInteger(payload.maxDepth, DEFAULT_PAYLOAD_LIMITS.maxDepth),
    maxMessageChars: positiveInteger(
      payload.maxMessageChars,
      DEFAULT_PAYLOAD_LIMITS.maxMessageChars,
    ),
  };
}

/** The route groups the rate limit counts, and who is counted. */
export type RateLimitGroup = 'createJob' | 'updateJob' | 'renewToken' | 'exchangeToken';
export type RateLimitKind = 'user' | 'job' | 'workload';
export type RateLimits = {
  mode: LimitMode;
  store: 'postgres' | 'memory';
  windowSeconds: number;
  /** Requests per window, per group and principal kind. A kind not listed is not counted. */
  limits: Record<RateLimitGroup, Partial<Record<RateLimitKind, number>>>;
};

export const DEFAULT_RATE_LIMITS: Readonly<RateLimits> = Object.freeze({
  mode: 'off',
  store: 'postgres',
  windowSeconds: 60,
  limits: Object.freeze({
    createJob: Object.freeze({ user: 30 }),
    updateJob: Object.freeze({ user: 120, job: 300 }),
    renewToken: Object.freeze({ job: 12 }),
    exchangeToken: Object.freeze({ job: 12, workload: 600 }),
  }),
}) as Readonly<RateLimits>;

const MIN_WINDOW_SECONDS = 10;
const MAX_WINDOW_SECONDS = 3600;

/**
 * `api.jobsApiLimits.rateLimit`. Missing or invalid values read as the schema
 * defaults: mode off, the Postgres store, a 60 s window (10 to 3,600), and the default limit for
 * each group and kind (a configured limit must be a positive integer).
 */
export function rateLimits(config: AppConfig | undefined): RateLimits {
  const api = record((config as { api?: unknown } | undefined)?.api);
  const block = record(record(api.jobsApiLimits).rateLimit);
  const mode: LimitMode = block.mode === 'log' || block.mode === 'enforce' ? block.mode : 'off';
  const store = block.store === 'memory' ? 'memory' : 'postgres';
  const window = block.windowSeconds;
  const windowSeconds =
    typeof window === 'number' &&
    Number.isInteger(window) &&
    window >= MIN_WINDOW_SECONDS &&
    window <= MAX_WINDOW_SECONDS
      ? window
      : DEFAULT_RATE_LIMITS.windowSeconds;
  const configured = record(block.limits);
  const limits = {} as RateLimits['limits'];
  for (const group of Object.keys(DEFAULT_RATE_LIMITS.limits) as RateLimitGroup[]) {
    const defaults = DEFAULT_RATE_LIMITS.limits[group];
    const own = record(configured[group]);
    const out: Partial<Record<RateLimitKind, number>> = {};
    for (const kind of Object.keys(defaults) as RateLimitKind[]) {
      out[kind] = positiveInteger(own[kind], defaults[kind]!);
    }
    limits[group] = out;
  }
  return { mode, store, windowSeconds, limits };
}
