/**
 * Renewing a job token: a live token, or one expired less than
 * `RENEWAL_GRACE_SECONDS` ago, for a job type whose profile is renewable, buys a new token that
 * reaches no further. The new token keeps `sub`, `act`, `ver` and `orig_iat`, with a new `jti` and
 * `iat`, and lives `min(held lifetime, profile.ttlSeconds)`, cut short at `orig_iat +
 * profile.maxTotalSeconds` (default 24 h): a chain of renewals ends there.
 *
 * Renewal is not single-use: the old token stays valid until its own `exp`. Every token is short
 * (at most the profile's `ttlSeconds`) and bound to the job row's status and `token_version`, so a
 * leaked old token dies with its `exp`, when the job finishes, or when the version is bumped.
 */
import { SignJWT } from 'jose';
import { TOKEN_TYPES } from '@curvenote/scms-core/server';
import type {
  AuthorizationDetail,
  JobTokenClaims,
  TokenProfile,
} from '@curvenote/scms-core/server';
import type { JobPrincipal } from '../authz/types.js';
import { canonicalDetails, isJobTokenDetails, widerThan } from './details.js';
import { checkJobRow, checkJobTokenClaims, jobPrincipal } from './verify.server.js';
import {
  DEFAULT_JOB_TOKEN_MAX_TOTAL_SECONDS,
  MachineTokensNotConfigured,
  RENEWAL_GRACE_SECONDS,
  type JobTokenLookup,
  type MachineTokenKeys,
  type Verified,
} from './types.js';

/**
 * The details a renewal asks for: given, or read only once the held token and
 * its job row have verified, so a caller that cannot renew never has its body read. The reader
 * gets the held claims (a route checks the job they are for before it reads) and may throw a
 * `Response` (400 or 413).
 */
export type RequestedRenewalDetails =
  | AuthorizationDetail[]
  | undefined
  | ((held: JobTokenClaims) => Promise<AuthorizationDetail[] | undefined>);

export async function renewJobToken(
  current: string,
  requested: RequestedRenewalDetails,
  keys: MachineTokenKeys,
  opts: {
    jobs: JobTokenLookup;
    /** The job type's token profile (`profileFor`); none, or not renewable, refuses. */
    profile: (jobType: string) => TokenProfile | null | undefined;
    now?: number;
  },
): Promise<Verified<JobTokenClaims, JobPrincipal> & { token?: string }> {
  if (!keys) throw new MachineTokensNotConfigured();
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const checked = await checkJobTokenClaims(current, keys, {
    now,
    graceSeconds: RENEWAL_GRACE_SECONDS,
  });
  if (!checked.ok) return checked;
  const held = checked.claims;
  const rowFailure = await checkJobRow(held, opts.jobs);
  if (rowFailure) return rowFailure;
  const profile = opts.profile(held.act.job_type);
  if (!profile?.renewable || profile.jobType !== held.act.job_type) {
    return { ok: false, failure: 'renewable' };
  }

  const asked = typeof requested === 'function' ? await requested(held) : requested;
  const wanted = asked ?? held.authorization_details;
  if (!isJobTokenDetails(wanted)) return { ok: false, failure: 'claims' };
  if (widerThan(wanted, held.authorization_details).length > 0) {
    return { ok: false, failure: 'narrower' };
  }
  // Signed with only the members each type defines, and no duplicates
  const details = canonicalDetails(wanted);

  const lifetime = Math.min(held.exp - held.iat, profile.ttlSeconds);
  const endOfChain =
    held.orig_iat + (profile.maxTotalSeconds ?? DEFAULT_JOB_TOKEN_MAX_TOTAL_SECONDS);
  const exp = Math.min(now + lifetime, endOfChain);
  if (exp <= now) return { ok: false, failure: 'max_total' };

  const claims: JobTokenClaims = {
    iss: held.iss,
    aud: held.aud,
    sub: held.sub,
    act: { sub: held.act.sub, client: held.act.client, job_type: held.act.job_type },
    jti: crypto.randomUUID(),
    ver: held.ver,
    iat: now,
    orig_iat: held.orig_iat,
    exp,
    authorization_details: details,
  };
  const token = await new SignJWT({ ...claims } as Record<string, unknown>)
    .setProtectedHeader({ alg: 'EdDSA', typ: TOKEN_TYPES.job, kid: keys.kid })
    .sign(keys.privateKey);
  return { ok: true, claims, principal: jobPrincipal(claims), token };
}
