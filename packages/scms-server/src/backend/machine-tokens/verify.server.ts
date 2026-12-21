/**
 * Verifying the three scoped machine tokens. Each verifier checks in a fixed order and
 * names the first failure; the signature is checked with jose `compactVerify` and an explicit
 * algorithm, the claims in code. Nothing here logs.
 *
 * Order for a job token: malformed, typ, alg, kid, signature, iss, aud, exp, iat, claims, then the
 * job row (job, job_type, status, ver, owner). A cron token stops after claims; a queue stamp checks
 * malformed, typ, alg, signature, iss, iat, claims, then the message it came with.
 */
import { compactVerify } from 'jose';
import { TOKEN_TYPES } from '@curvenote/scms-core/server';
import type {
  CronTokenClaims,
  EndpointDetail,
  JobTokenClaims,
  QueueStampClaims,
} from '@curvenote/scms-core/server';
import type { CronPrincipal, JobPrincipal } from '../authz/types.js';
import { isInactiveAccount } from '../inactiveAccount.server.js';
import {
  grantsFromDetails,
  isAuthorizationDetails,
  isJobTokenDetails,
  isNonEmptyString,
} from './details.js';
import {
  ACTIVE_JOB_STATUSES,
  CLOCK_SKEW_SECONDS,
  CRON_TOKEN_TTL_SECONDS,
  MAX_JOB_TOKEN_LIFETIME_SECONDS,
  MAX_JOB_TOKEN_TOTAL_SECONDS,
  MAX_TOKEN_LENGTH,
  MachineTokensNotConfigured,
  type JobTokenLookup,
  type MachineTokenKeys,
  type TokenFailure,
  type Verified,
} from './types.js';

type Fail = { ok: false; failure: TokenFailure };
const fail = (failure: TokenFailure): Fail => ({ ok: false, failure });

const SEGMENT = /^[A-Za-z0-9_-]+$/;
const SIGNATURE = /^[A-Za-z0-9_-]*$/;

type Header = Record<string, unknown>;

function decodeJson(segment: string): unknown {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The header of a compact JWS, or null when the token is not one. */
function parseHeader(token: unknown): Header | null {
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  if (!SEGMENT.test(header) || !SEGMENT.test(payload) || !SIGNATURE.test(signature)) return null;
  const decoded = decodeJson(header);
  return isRecord(decoded) ? decoded : null;
}

function nowSeconds(now?: number) {
  return now ?? Math.floor(Date.now() / 1000);
}

function requireKeys(keys: MachineTokenKeys | null | undefined): MachineTokenKeys {
  if (!keys) throw new MachineTokensNotConfigured();
  return keys;
}

/**
 * Steps malformed → signature: the claims object when the token is a compact JWS of this `typ` and
 * `alg`, signed by the key `kid` names (or by `key` when given: the stamp has no kid).
 */
async function checkSigned(
  token: string,
  expected: { typ: string; alg: 'EdDSA' | 'HS256' },
  keyFor: (header: Header) => CryptoKey | Uint8Array | TokenFailure,
): Promise<Fail | { ok: true; claims: Record<string, unknown> }> {
  const header = parseHeader(token);
  if (!header) return fail('malformed');
  if (header.typ !== expected.typ) return fail('typ');
  if (header.alg !== expected.alg) return fail('alg');
  const key = keyFor(header);
  if (typeof key === 'string') return fail(key);
  let payload: Uint8Array;
  try {
    ({ payload } = await compactVerify(token, key, { algorithms: [expected.alg] }));
  } catch {
    return fail('signature');
  }
  let claims: unknown;
  try {
    claims = JSON.parse(new TextDecoder().decode(payload));
  } catch {
    return fail('claims');
  }
  return isRecord(claims) ? { ok: true, claims } : fail('claims');
}

function edKey(keys: MachineTokenKeys) {
  return (header: Header): CryptoKey | TokenFailure => {
    if (typeof header.kid !== 'string') return 'kid';
    return keys.verifyKeys.get(header.kid) ?? 'kid';
  };
}

/** Steps iss → iat for job and cron tokens. */
function checkTimes(
  claims: Record<string, unknown>,
  keys: MachineTokenKeys,
  opts: { now: number; graceSeconds: number; maxLifetime: number },
): Fail | null {
  if (claims.iss !== keys.issuer) return fail('iss');
  if (claims.aud !== keys.audience) return fail('aud');
  const { exp, iat } = claims;
  if (typeof exp !== 'number' || !Number.isFinite(exp)) return fail('exp');
  if (exp <= opts.now && !(opts.now - exp < opts.graceSeconds)) return fail('exp');
  if (typeof iat !== 'number' || !Number.isFinite(iat)) return fail('iat');
  if (iat > opts.now + CLOCK_SKEW_SECONDS) return fail('iat');
  if (exp - iat > opts.maxLifetime) return fail('iat');
  return null;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/** `orig_iat`: a number no later than `iat`, and `exp` at most 30 days after it. */
function origIatValid(claims: Record<string, unknown>): boolean {
  const { orig_iat: origIat, iat, exp } = claims;
  return (
    typeof origIat === 'number' &&
    Number.isFinite(origIat) &&
    typeof iat === 'number' &&
    typeof exp === 'number' &&
    origIat <= iat &&
    exp - origIat <= MAX_JOB_TOKEN_TOTAL_SECONDS + CLOCK_SKEW_SECONDS
  );
}

function jobClaimsValid(claims: Record<string, unknown>): claims is JobTokenClaims {
  const act = claims.act;
  return (
    isNonEmptyString(claims.sub) &&
    isRecord(act) &&
    typeof act.sub === 'string' &&
    /^job:.+$/.test(act.sub) &&
    isNonEmptyString(act.client) &&
    isNonEmptyString(act.job_type) &&
    isNonEmptyString(claims.jti) &&
    isPositiveInteger(claims.ver) &&
    origIatValid(claims) &&
    isJobTokenDetails(claims.authorization_details)
  );
}

/** Steps 1–9 of a job token, without the job row: shared by verify and renewal. */
export async function checkJobTokenClaims(
  token: string,
  keys: MachineTokenKeys,
  opts: { now: number; graceSeconds: number },
): Promise<Fail | { ok: true; claims: JobTokenClaims }> {
  const signed = await checkSigned(token, { typ: TOKEN_TYPES.job, alg: 'EdDSA' }, edKey(keys));
  if (!signed.ok) return signed;
  const { claims } = signed;
  const times = checkTimes(claims, keys, {
    ...opts,
    maxLifetime: MAX_JOB_TOKEN_LIFETIME_SECONDS + CLOCK_SKEW_SECONDS,
  });
  if (times) return times;
  if (!jobClaimsValid(claims)) return fail('claims');
  return { ok: true, claims };
}

export function jobPrincipal(claims: JobTokenClaims): JobPrincipal {
  return {
    kind: 'job',
    jobId: claims.act.sub.slice('job:'.length),
    jobType: claims.act.job_type,
    onBehalfOf: claims.sub,
    client: claims.act.client,
    jti: claims.jti,
    grants: grantsFromDetails(claims.authorization_details),
  };
}

/**
 * Step 10: the job row is there, of the token's type, queued or running, at the token's version,
 * and its owner's account is active. A job token is a user-derived machine credential, so it dies
 * with the account of the user who started the job — as the legacy handshake does — on verify and
 * on renewal.
 */
export async function checkJobRow(
  claims: JobTokenClaims,
  jobs: JobTokenLookup,
): Promise<Fail | null> {
  const row = await jobs.find(claims.act.sub.slice('job:'.length));
  if (!row) return fail('job');
  if (row.job_type !== claims.act.job_type) return fail('job_type');
  if (!ACTIVE_JOB_STATUSES.includes(row.status)) return fail('status');
  if (row.token_version !== claims.ver) return fail('ver');
  if (row.invoked_by && isInactiveAccount(row.invoked_by)) return fail('owner');
  return null;
}

export async function verifyJobToken(
  token: string,
  keys: MachineTokenKeys,
  opts: { jobs: JobTokenLookup; now?: number; graceSeconds?: number },
): Promise<Verified<JobTokenClaims, JobPrincipal>> {
  const k = requireKeys(keys);
  const checked = await checkJobTokenClaims(token, k, {
    now: nowSeconds(opts.now),
    graceSeconds: opts.graceSeconds ?? 0,
  });
  if (!checked.ok) return checked;
  const rowFailure = await checkJobRow(checked.claims, opts.jobs);
  if (rowFailure) return rowFailure;
  return { ok: true, claims: checked.claims, principal: jobPrincipal(checked.claims) };
}

export async function verifyCronToken(
  token: string,
  keys: MachineTokenKeys,
  opts: { now?: number } = {},
): Promise<Verified<CronTokenClaims, CronPrincipal>> {
  const k = requireKeys(keys);
  const signed = await checkSigned(token, { typ: TOKEN_TYPES.cron, alg: 'EdDSA' }, edKey(k));
  if (!signed.ok) return signed;
  const { claims } = signed;
  const times = checkTimes(claims, k, {
    now: nowSeconds(opts.now),
    graceSeconds: 0,
    maxLifetime: CRON_TOKEN_TTL_SECONDS,
  });
  if (times) return times;
  const details = claims.authorization_details;
  if (
    !isNonEmptyString(claims.jti) ||
    !isAuthorizationDetails(details) ||
    details.length !== 1 ||
    details[0].type !== 'endpoint'
  ) {
    return fail('claims');
  }
  const cronClaims = claims as CronTokenClaims;
  return {
    ok: true,
    claims: cronClaims,
    principal: {
      kind: 'cron',
      jti: cronClaims.jti,
      grants: grantsFromDetails(details as [EndpointDetail]),
    },
  };
}

/**
 * Pure: no database. Whether the job runs stays the row's decision (runHandler runs only QUEUED rows).
 * The signature is checked with the current stamp secret, then with each previous one
 * in config order: a stamp has no expiry, so one minted before a rotation can still be queued.
 */
export async function verifyQueueStamp(
  token: string,
  keys: MachineTokenKeys,
  message: { job_id: string; job_type: string },
): Promise<Verified<QueueStampClaims, null>> {
  const k = requireKeys(keys);
  const expected = { typ: TOKEN_TYPES.queue, alg: 'HS256' } as const;
  let signed = await checkSigned(token, expected, () => k.queueStampKey);
  for (const previous of k.previousQueueStampKeys ?? []) {
    if (signed.ok || signed.failure !== 'signature') break;
    signed = await checkSigned(token, expected, () => previous);
  }
  if (!signed.ok) return signed;
  const { claims } = signed;
  if (claims.iss !== k.issuer) return fail('iss');
  if (typeof claims.iat !== 'number' || !Number.isFinite(claims.iat)) return fail('iat');
  if (!isNonEmptyString(claims.jobId) || !isNonEmptyString(claims.jobType)) return fail('claims');
  if (claims.jobId !== message.job_id || claims.jobType !== message.job_type) {
    return fail('message');
  }
  return { ok: true, claims: claims as QueueStampClaims, principal: null };
}

/** Reads the header only, never verifies. For choosing a verifier. */
export function peekTokenType(token: string): 'queue' | 'job' | 'cron' | 'legacy' | null {
  const header = parseHeader(token);
  if (!header) return null;
  switch (header.typ) {
    case TOKEN_TYPES.queue:
      return 'queue';
    case TOKEN_TYPES.job:
      return 'job';
    case TOKEN_TYPES.cron:
      return 'cron';
    case undefined:
      return 'legacy';
    default:
      return typeof header.typ === 'string' && header.typ.toUpperCase() === 'JWT' ? 'legacy' : null;
  }
}
