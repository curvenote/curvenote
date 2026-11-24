/**
 * App config, loader args, route contexts and a small Prisma stand-in for tests.
 *
 * Mocks are hoisted per test file, so each test keeps its own `vi.mock` and plugs these into the
 * factory: `getConfig: async () => testConfig()`, `getPrismaClient: async () => fakePrisma(...)`.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { withApiBaseUrl, withBaseUrl } from '@curvenote/scms-core/server';
import type { AuthorizationDetail, JobTokenClaims } from '@curvenote/scms-core/server';
import type { HandshakeTokenClaims } from '../backend/jwt.context.server.js';
import type { JobPrincipal } from '../backend/authz/types.js';
import { grantsFromDetails } from '../backend/machine-tokens/details.js';
import { getUserScopesSet } from '../backend/scopes.helpers.server.js';
import { TEST_MACHINE_KEYS, TEST_SECRETS } from './tokens.js';
import { TEST_IDS, type FixtureUser } from './users.js';

/**
 * Every key optional, all the way down. An explicit `undefined` in an override unsets the key. A
 * string enum of the generated config types also takes its values as plain strings (`'log'`).
 */
export type DeepPartial<T> = T extends string
  ? T | `${T}`
  : T extends (...args: any[]) => any
    ? T
    : T extends readonly (infer U)[]
      ? readonly U[]
      : T extends object
        ? { [K in keyof T]?: DeepPartial<T[K]> }
        : T;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepMerge(base: Record<string, unknown>, overrides: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete out[key];
    } else if (isPlainObject(value) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key] as Record<string, unknown>, value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/**
 * The app config `withContext` and the route handlers see: the test issuers and secrets, the
 * handshake route guard enforced, the authz shadow logging (as the SCMS test config sets it), the
 * test machine token keys (`TEST_MACHINE_KEYS`), and the submissions service account `sa-1`.
 * `overrides` merge
 * deeply; `{ api: { handshakeRouteGuard: undefined } }` leaves the guard to the schema default.
 */
export function testConfig(overrides: DeepPartial<AppConfig> = {}): AppConfig {
  const base = {
    name: 'test',
    api: {
      handshakeIssuer: TEST_SECRETS.handshakeIssuer,
      handshakeSigningSecret: TEST_SECRETS.handshakeSecret,
      handshakeRouteGuard: 'enforce',
      authzShadow: 'log',
      machineTokens: {
        issuer: TEST_MACHINE_KEYS.issuer,
        audience: TEST_MACHINE_KEYS.audience,
        kid: TEST_MACHINE_KEYS.kid,
        privateKeyPem: TEST_MACHINE_KEYS.privateKeyPem,
        queueStampSecret: TEST_MACHINE_KEYS.queueStampSecret,
      },
      submissionsServiceAccount: { id: TEST_IDS.serviceAccount },
      sessionTokenIssuer: `${TEST_IDS.origin}/v1/tokens/session`,
      sessionTokenAudience: `${TEST_IDS.origin}/v1`,
      tokenConfigUrl: `${TEST_IDS.origin}/v1/tokens/config`,
      jwtSigningSecret: TEST_SECRETS.jwtSigningSecret,
      previewIssuer: TEST_SECRETS.previewIssuer,
      previewSigningSecret: TEST_SECRETS.previewSecret,
      privateCDNSigningInfo: {},
    },
    app: {},
    auth: {},
  };
  return deepMerge(base, overrides as Record<string, unknown>) as unknown as AppConfig;
}

export type TestArgs = LoaderFunctionArgs & ActionFunctionArgs;

/** Loader/action args for `method path` on the test origin; `pattern` is React Router's matched route pattern. */
export function argsFor(
  method: string,
  path: string,
  opts: {
    authorization?: string;
    cookie?: string;
    params?: Record<string, string>;
    body?: BodyInit;
    headers?: Record<string, string>;
    pattern?: string;
  } = {},
): TestArgs {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.authorization) headers.Authorization = opts.authorization;
  if (opts.cookie) headers.Cookie = opts.cookie;
  return {
    request: new Request(`${TEST_IDS.origin}${path}`, { method, headers, body: opts.body }),
    params: opts.params ?? {},
    ...(opts.pattern === undefined ? {} : { pattern: opts.pattern }),
    context: {},
  } as unknown as TestArgs;
}

/** The fields route tests read from a context, as a plain object. */
export type RouteCtx = {
  request: Request;
  $config: AppConfig;
  user: FixtureUser | undefined;
  scopes: string[];
  authorized: {
    user: boolean;
    preview: boolean;
    curvenote: boolean;
    handshake: boolean;
    job: boolean;
  };
  claims: {
    handshake: HandshakeTokenClaims | undefined;
    preview: undefined;
    curvenote: { aud: string } | undefined;
    job: JobTokenClaims | undefined;
  };
  $handshakeClaims: HandshakeTokenClaims | undefined;
  $jobPrincipal: JobPrincipal | undefined;
  $jobTokenClaims: JobTokenClaims | undefined;
  asApiUrl: (path: string) => string;
  asBaseUrl: (path: string) => string;
  site?: unknown;
  work?: unknown;
};

/**
 * A plain context for route tests that mock the wrapper, with the fields a real `Context` exposes
 * after `withContext`. `handshake` makes it a verified job handshake (no user unless given: pass
 * `users.serviceAccount()` for what the real `withContext` loads). `curvenote` marks a user API
 * token. A real `Context` gets a handshake only by verifying `legacy.jobToken(...)`.
 *
 * `job` makes it a verified scoped job token: no user, `authorized.job`, and a job
 * principal whose grants come from `details` (default: `update` on the job), as the real verifier
 * builds them. A real `Context` gets one only by verifying `machine.jobToken(...)`.
 */
export function routeCtx(
  opts: {
    user?: FixtureUser;
    handshake?: { jobId: string; jobType: string; expiry?: number };
    job?: {
      jobId: string;
      jobType: string;
      invokedBy?: string;
      details?: AuthorizationDetail[];
    };
    curvenote?: boolean;
    config?: DeepPartial<AppConfig>;
    request?: Request;
    site?: unknown;
    work?: unknown;
  } = {},
): RouteCtx {
  const request = opts.request ?? new Request(`${TEST_IDS.origin}/`);
  const handshake: HandshakeTokenClaims | undefined = opts.handshake
    ? {
        audience: opts.handshake.jobType,
        jobId: opts.handshake.jobId,
        expiry: opts.handshake.expiry ?? Math.floor(Date.now() / 1000) + 60 * 60,
      }
    : undefined;
  const curvenote = !!opts.curvenote;
  const job = opts.job ? jobTokenFor(opts.job) : undefined;
  const ctx: RouteCtx = {
    request,
    $config: testConfig(opts.config),
    user: opts.user,
    scopes: opts.user ? Array.from(getUserScopesSet(opts.user)) : [],
    authorized: {
      user: !!opts.user,
      preview: false,
      curvenote,
      handshake: !!handshake,
      job: !!job,
    },
    claims: {
      handshake,
      preview: undefined,
      curvenote: curvenote ? { aud: 'test' } : undefined,
      job: job?.claims,
    },
    $handshakeClaims: handshake,
    $jobPrincipal: job?.principal,
    $jobTokenClaims: job?.claims,
    asApiUrl: withApiBaseUrl(request),
    asBaseUrl: withBaseUrl(request),
  };
  if ('site' in opts) ctx.site = opts.site;
  if ('work' in opts) ctx.work = opts.work;
  return ctx;
}

/** The claims and principal a verified job token gives, without signing one. */
function jobTokenFor(job: NonNullable<Parameters<typeof routeCtx>[0]>['job'] & object): {
  claims: JobTokenClaims;
  principal: JobPrincipal;
} {
  const details = job.details ?? [{ type: 'job', id: job.jobId, actions: ['update'] }];
  const iat = Math.floor(Date.now() / 1000);
  const claims: JobTokenClaims = {
    iss: TEST_MACHINE_KEYS.issuer,
    aud: TEST_MACHINE_KEYS.audience,
    sub: job.invokedBy ?? 'user-invoker',
    act: { sub: `job:${job.jobId}`, client: 'test-worker', job_type: job.jobType },
    jti: `jti-${job.jobId}`,
    ver: 1,
    iat,
    orig_iat: iat,
    exp: iat + 3600,
    authorization_details: details,
  };
  return {
    claims,
    principal: {
      kind: 'job',
      jobId: job.jobId,
      jobType: job.jobType,
      onBehalfOf: claims.sub,
      client: claims.act.client,
      jti: claims.jti,
      grants: grantsFromDetails(details),
    },
  };
}

/** A job row as `fakePrisma().job.findUnique` returns it. */
export type FixtureJobRow = { id: string } & Record<string, unknown>;

type FindUniqueArgs<W> = { where: W } & Record<string, unknown>;

/**
 * Stubs for a test's own `vi.mock` of `getPrismaClient`. Users come back as the database holds
 * them (no `system_scopes`: `getUserById` adds those), and there are no `SystemRoleScope` rows, so
 * the code defaults apply. Wrap a method in `vi.fn` to watch its calls.
 */
export function fakePrisma(opts: { users?: FixtureUser[]; jobs?: FixtureJobRow[] } = {}) {
  return {
    user: {
      async findUnique({ where }: FindUniqueArgs<{ id?: string }>) {
        const found = (opts.users ?? []).find((u) => u.id === where?.id);
        if (!found) return null;
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { system_scopes, ...row } = found;
        return structuredClone(row);
      },
    },
    systemRoleScope: {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      async findUnique(_args: FindUniqueArgs<{ role?: string }>) {
        return null;
      },
    },
    job: {
      async findUnique({ where }: FindUniqueArgs<{ id?: string }>) {
        const found = (opts.jobs ?? []).find((j) => j.id === where?.id);
        return found ? structuredClone(found) : null;
      },
    },
  };
}
