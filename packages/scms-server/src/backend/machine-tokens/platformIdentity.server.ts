/**
 * Platform identity: a Cloud Run worker proves who it is with a Google-signed identity
 * token (its metadata server's `format=full` token, `aud` = the SCMS v1 base it derives from its
 * job URL), and `POST /v1/jobs/:jobId/token/exchange` swaps it for the job token stored at dispatch.
 *
 * `api.platformIdentity` is off unless `audiences` and `workers` are both non-empty. The verifier
 * takes RS256 only (as Google signs), from an allowed issuer, for a configured audience, at most an
 * hour long and not from the future, with `email_verified` and an email (and the rule's `sub`, when
 * it names one) that a worker rule lists. Keys come from an injected source: Google's JWKS by
 * default (`createRemoteJWKSet`, one per URL per process), or, for tests and local runs only,
 * an inline `testJwks` (refused, here and by the build check, outside test, ci-test and
 * development).
 *
 * Nothing here logs. A config error names config paths, never values.
 */
import {
  createLocalJWKSet,
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JSONWebKeySet,
  type JWTVerifyGetKey,
  type RemoteJWKSetOptions,
} from 'jose';
import { MAX_TOKEN_LENGTH } from './types.js';
import { configEnvironmentFromEnv, isRelaxedSecretEnvironment } from '../../config-secrets.js';

export const GOOGLE_IDENTITY_ISSUERS: readonly string[] = Object.freeze([
  'https://accounts.google.com',
  'accounts.google.com',
]);
export const GOOGLE_IDENTITY_JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs';

/** Clock tolerance for `exp` and `nbf`, seconds. */
const IDENTITY_CLOCK_TOLERANCE_SECONDS = 30;
/** How far ahead of the clock `iat` may be, seconds. */
const IDENTITY_IAT_SKEW_SECONDS = 60;
/** Google identity tokens live an hour; a minute over allows for rounding. */
const IDENTITY_MAX_LIFETIME_SECONDS = 3660;

const PRIVATE_JWK_MEMBERS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'];

export type WorkerIdentityRule = { email: string; sub?: string; jobTypes: readonly string[] };

export type PlatformIdentityConfig = {
  audiences: readonly string[];
  issuers: readonly string[];
  jwksUri: string;
  /** Tests and local runs only: keys used instead of `jwksUri`. */
  testJwks?: JSONWebKeySet;
  workers: readonly WorkerIdentityRule[];
};

/** `api.platformIdentity` is set but invalid. The message names config paths, never values. */
export class PlatformIdentityConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlatformIdentityConfigError';
  }
}

export type PlatformIdentity = { email: string; sub: string; rule: WorkerIdentityRule };

export type IdentityFailure =
  | 'malformed'
  | 'alg'
  | 'keys'
  | 'signature'
  | 'iss'
  | 'aud'
  | 'exp'
  | 'iat'
  | 'email'
  | 'not_allowed';

export type IdentityResult =
  { ok: true; identity: PlatformIdentity } | { ok: false; failure: IdentityFailure };

/** The injectable key source: jose's `JWTVerifyGetKey`. */
export type IdentityKeySource = JWTVerifyGetKey;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

const PATH = 'api.platformIdentity';

function fail(message: string): never {
  throw new PlatformIdentityConfigError(message);
}

function stringList(value: unknown, path: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(isNonEmptyString)) {
    fail(`${path} must be a list of non-empty strings`);
  }
  return value as string[];
}

function urlWith(value: string, protocols: string[]): boolean {
  try {
    return protocols.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function readTestJwks(value: unknown, environment: string | undefined): JSONWebKeySet | undefined {
  if (value === undefined) return undefined;
  const path = `${PATH}.testJwks`;
  // The same rule as the build check and the test machine key: only test, ci-test and
  // development may trust an inline key set (the test issuer's private key is in the repository)
  if (process.env.NODE_ENV === 'production' || !isRelaxedSecretEnvironment(environment)) {
    fail(`${path} is for tests and local runs only (test, ci-test and development)`);
  }
  const keys = record(value).keys;
  if (!Array.isArray(keys) || keys.length === 0) fail(`${path}.keys must be a non-empty list`);
  keys.forEach((key, index) => {
    const jwk = record(key);
    if (jwk.kty !== 'RSA' || !isNonEmptyString(jwk.n) || !isNonEmptyString(jwk.e)) {
      fail(`${path}.keys[${index}] must be an RSA public key (kty, n, e)`);
    }
    if (PRIVATE_JWK_MEMBERS.some((member) => member in jwk)) {
      fail(`${path}.keys[${index}] holds a private key member; give the public key only`);
    }
  });
  return value as JSONWebKeySet;
}

function readWorkers(
  value: unknown[],
  hasProfile: ((jobType: string) => boolean) | undefined,
): WorkerIdentityRule[] {
  const seen = new Set<string>();
  return value.map((item, index) => {
    const path = `${PATH}.workers[${index}]`;
    const raw = record(item);
    const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
    if (!/^[^@\s]+@[^@\s]+\.gserviceaccount\.com$/.test(email)) {
      fail(`${path}.email must be a service account email (ending .gserviceaccount.com)`);
    }
    if (seen.has(email)) fail(`${path}.email is listed twice in ${PATH}.workers`);
    seen.add(email);
    if (raw.sub !== undefined && !isNonEmptyString(raw.sub)) {
      fail(`${path}.sub must be a non-empty string when set`);
    }
    const jobTypes = stringList(raw.jobTypes, `${path}.jobTypes`);
    if (jobTypes.length === 0) fail(`${path}.jobTypes must list at least one job type`);
    if (hasProfile) {
      jobTypes.forEach((jobType, typeIndex) => {
        if (!hasProfile(jobType)) {
          fail(`${path}.jobTypes[${typeIndex}] names a job type with no token profile`);
        }
      });
    }
    return {
      email,
      ...(raw.sub === undefined ? {} : { sub: raw.sub as string }),
      jobTypes: Object.freeze([...jobTypes]),
    };
  });
}

/**
 * `api.platformIdentity`, or null when off (absent, or `audiences` or `workers` empty). Throws
 * `PlatformIdentityConfigError` (paths only) when it is invalid: `jwksUri` not https; an audience
 * not an absolute URL; no issuers; a worker email not ending in .gserviceaccount.com, listed
 * twice, or with no job types; `testJwks` with anything but RSA public keys, or outside test,
 * ci-test and development (`opts.environment`, default the build's config environment); and,
 * with `opts.hasProfile`, a job type with no token profile.
 */
export function platformIdentityConfig(
  config: AppConfig | undefined,
  opts: {
    hasProfile?: (jobType: string) => boolean;
    /** The config environment; default as the build resolves it (`configEnvironmentFromEnv`). */
    environment?: string;
  } = {},
): PlatformIdentityConfig | null {
  const api = record((config as { api?: unknown } | undefined)?.api);
  if (api.platformIdentity === undefined || api.platformIdentity === null) return null;
  const block = record(api.platformIdentity);
  const audiences = stringList(block.audiences, `${PATH}.audiences`);
  const workers = block.workers === undefined ? [] : block.workers;
  if (!Array.isArray(workers)) fail(`${PATH}.workers must be a list`);
  if (audiences.length === 0 || workers.length === 0) return null;

  if (!audiences.every((audience) => urlWith(audience, ['https:', 'http:']))) {
    fail(`${PATH}.audiences must be absolute URLs (the SCMS v1 base a worker derives)`);
  }
  const issuers =
    block.issuers === undefined
      ? [...GOOGLE_IDENTITY_ISSUERS]
      : stringList(block.issuers, `${PATH}.issuers`);
  if (issuers.length === 0) fail(`${PATH}.issuers must list at least one issuer`);
  const jwksUri = block.jwksUri === undefined ? GOOGLE_IDENTITY_JWKS_URI : block.jwksUri;
  if (typeof jwksUri !== 'string' || !urlWith(jwksUri, ['https:'])) {
    fail(`${PATH}.jwksUri must be an https URL`);
  }
  const environment = 'environment' in opts ? opts.environment : configEnvironmentFromEnv();
  const testJwks = readTestJwks(block.testJwks, environment);
  return {
    audiences: Object.freeze([...audiences]),
    issuers: Object.freeze([...issuers]),
    jwksUri,
    ...(testJwks ? { testJwks } : {}),
    workers: Object.freeze(readWorkers(workers, opts.hasProfile)),
  };
}

/** A remote key set on `jwksUri`, built afresh (tests pass jose's `customFetch` in `extra`). */
export function remoteIdentityKeySource(
  jwksUri: string,
  extra: Partial<RemoteJWKSetOptions> = {},
): IdentityKeySource {
  return createRemoteJWKSet(new URL(jwksUri), {
    timeoutDuration: 5000,
    cooldownDuration: 30_000,
    cacheMaxAge: 600_000,
    ...extra,
  });
}

const remoteSources = new Map<string, IdentityKeySource>();
const localSources = new WeakMap<object, IdentityKeySource>();

/** `remoteIdentityKeySource(jwksUri)`, one per URL per process, so its key cache is shared. */
export function defaultIdentityKeySource(jwksUri: string): IdentityKeySource {
  let source = remoteSources.get(jwksUri);
  if (!source) {
    source = remoteIdentityKeySource(jwksUri);
    remoteSources.set(jwksUri, source);
  }
  return source;
}

/** The key source a config names: its `testJwks` when set, else Google's (or `jwksUri`'s). */
export function identityKeySourceFor(cfg: PlatformIdentityConfig): IdentityKeySource {
  if (!cfg.testJwks) return defaultIdentityKeySource(cfg.jwksUri);
  let source = localSources.get(cfg.testJwks);
  if (!source) {
    source = createLocalJWKSet(cfg.testJwks);
    localSources.set(cfg.testJwks, source);
  }
  return source;
}

/** A jose error's code, or undefined for anything else (a key source that failed to fetch). */
function joseCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && code.startsWith('ERR_') ? code : undefined;
}

function failureOf(error: unknown): IdentityFailure {
  switch (joseCode(error)) {
    case 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED':
    case 'ERR_JWKS_NO_MATCHING_KEY':
    case 'ERR_JWKS_MULTIPLE_MATCHING_KEYS':
      return 'signature';
    case 'ERR_JOSE_ALG_NOT_ALLOWED':
      return 'alg';
    case 'ERR_JWT_EXPIRED':
      return 'exp';
    case 'ERR_JWS_INVALID':
    case 'ERR_JWT_INVALID':
      return 'malformed';
    case 'ERR_JWT_CLAIM_VALIDATION_FAILED': {
      const claim = (error as { claim?: string }).claim;
      if (claim === 'iss') return 'iss';
      if (claim === 'aud') return 'aud';
      if (claim === 'exp') return 'exp';
      return 'iat';
    }
    default:
      // A key set that could not be fetched or read (network, timeout, a bad JWKS)
      return 'keys';
  }
}

/**
 * Verifies a Google identity token against `cfg`, stopping at the first failure, in this order:
 * malformed (not three segments, over 8,192 characters, header not JSON); alg (not RS256);
 * keys (the key set could not be fetched); signature (no key for the kid, or a bad signature);
 * iss; aud; exp (expired past 30 s, or a lifetime over an hour); iat (more than 60 s ahead);
 * email (no email, `email_verified` not true, or no `sub`); not_allowed (no rule for the email,
 * compared lower-cased, or the rule's `sub` differs). `now` is in seconds.
 */
export async function verifyPlatformIdentityToken(
  token: string,
  cfg: PlatformIdentityConfig,
  opts: { keys: IdentityKeySource; now?: number },
): Promise<IdentityResult> {
  const refuse = (failure: IdentityFailure): IdentityResult => ({ ok: false, failure });
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return refuse('malformed');
  if (token.split('.').length !== 3) return refuse('malformed');
  let alg: unknown;
  try {
    alg = decodeProtectedHeader(token).alg;
  } catch {
    return refuse('malformed');
  }
  if (alg !== 'RS256') return refuse('alg');

  const now = opts.now ?? Math.floor(Date.now() / 1000);
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, opts.keys, {
      algorithms: ['RS256'],
      issuer: [...cfg.issuers],
      audience: [...cfg.audiences],
      requiredClaims: ['exp', 'iat'],
      clockTolerance: IDENTITY_CLOCK_TOLERANCE_SECONDS,
      currentDate: new Date(now * 1000),
    }));
  } catch (error) {
    return refuse(failureOf(error));
  }

  const { iat, exp } = payload;
  if (typeof iat !== 'number' || typeof exp !== 'number') return refuse('iat');
  if (exp - iat > IDENTITY_MAX_LIFETIME_SECONDS) return refuse('exp');
  if (iat > now + IDENTITY_IAT_SKEW_SECONDS) return refuse('iat');

  const { email, sub } = payload;
  if (!isNonEmptyString(email) || payload.email_verified !== true || !isNonEmptyString(sub)) {
    return refuse('email');
  }
  const normalized = email.toLowerCase();
  const rule = cfg.workers.find((worker) => worker.email === normalized);
  if (!rule || (rule.sub !== undefined && rule.sub !== sub)) return refuse('not_allowed');
  return { ok: true, identity: { email: normalized, sub, rule } };
}
