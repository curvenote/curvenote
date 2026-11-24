/**
 * Minting the three scoped machine tokens. `now` is in seconds since the epoch.
 */
import { SignJWT } from 'jose';
import { TOKEN_TYPES } from '@curvenote/scms-core/server';
import type {
  CronTokenClaims,
  JobTokenClaims,
  ProfileJob,
  QueueStampClaims,
  TokenProfile,
} from '@curvenote/scms-core/server';
import { isJobTokenDetails, isNonEmptyString } from './details.js';
import {
  CRON_TOKEN_TTL_SECONDS,
  MAX_JOB_TOKEN_LIFETIME_SECONDS,
  MachineTokensNotConfigured,
  type MachineTokenKeys,
  type Minted,
} from './types.js';

function nowSeconds(now?: number) {
  return now ?? Math.floor(Date.now() / 1000);
}

function requireKeys(keys: MachineTokenKeys | null | undefined): MachineTokenKeys {
  if (!keys) throw new MachineTokensNotConfigured();
  return keys;
}

function sign(claims: object, header: Record<string, string>, key: CryptoKey | Uint8Array) {
  return new SignJWT({ ...claims } as Record<string, unknown>)
    .setProtectedHeader(header as { alg: string })
    .sign(key);
}

export async function mintJobToken(
  job: ProfileJob & { tokenVersion: number },
  profile: TokenProfile,
  keys: MachineTokenKeys,
  opts: { now?: number } = {},
): Promise<Minted<JobTokenClaims>> {
  const k = requireKeys(keys);
  // Refuse at mint what verify refuses: an empty subject, job id or job type
  if (!isNonEmptyString(job.invokedBy)) throw new Error(`Job ${job.id}: invokedBy is required`);
  if (!isNonEmptyString(job.id)) throw new Error('A job token needs a job id');
  if (!isNonEmptyString(job.type)) throw new Error(`Job ${job.id}: type is required`);
  if (profile.jobType !== job.type) {
    throw new Error(`Token profile for ${profile.jobType} cannot mint a token for ${job.type}`);
  }
  if (
    !Number.isInteger(profile.ttlSeconds) ||
    profile.ttlSeconds <= 0 ||
    profile.ttlSeconds > MAX_JOB_TOKEN_LIFETIME_SECONDS
  ) {
    throw new Error(
      `Token profile for ${profile.jobType}: ttlSeconds must be 1 to ${MAX_JOB_TOKEN_LIFETIME_SECONDS}`,
    );
  }
  if (!Number.isInteger(job.tokenVersion) || job.tokenVersion < 1) {
    throw new Error(`Job ${job.id}: tokenVersion must be a positive integer`);
  }
  const details = profile.details(job);
  if (!isJobTokenDetails(details)) {
    throw new Error(
      `Token profile for ${profile.jobType} gave an invalid authorization detail (an unsafe upload prefix, or an endpoint detail, which only a cron token carries?)`,
    );
  }
  const iat = nowSeconds(opts.now);
  const claims: JobTokenClaims = {
    iss: k.issuer,
    aud: k.audience,
    sub: job.invokedBy,
    act: { sub: `job:${job.id}`, client: profile.client, job_type: job.type },
    jti: crypto.randomUUID(),
    ver: job.tokenVersion,
    iat,
    orig_iat: iat,
    exp: iat + profile.ttlSeconds,
    authorization_details: details,
  };
  const token = await sign(
    claims,
    { alg: 'EdDSA', typ: TOKEN_TYPES.job, kid: k.kid },
    k.privateKey,
  );
  return { token, claims };
}

export async function mintCronToken(
  endpoint: { method: string; path: string },
  keys: MachineTokenKeys,
  opts: { now?: number } = {},
): Promise<Minted<CronTokenClaims>> {
  const k = requireKeys(keys);
  // Refuse at mint what verify refuses: an endpoint needs a method and a path
  if (!isNonEmptyString(endpoint?.method) || !isNonEmptyString(endpoint?.path)) {
    throw new Error('A cron token needs an endpoint method and path');
  }
  const iat = nowSeconds(opts.now);
  const claims: CronTokenClaims = {
    iss: k.issuer,
    aud: k.audience,
    jti: crypto.randomUUID(),
    iat,
    exp: iat + CRON_TOKEN_TTL_SECONDS,
    authorization_details: [
      { type: 'endpoint', method: endpoint.method, path: endpoint.path, actions: ['invoke'] },
    ],
  };
  const token = await sign(
    claims,
    { alg: 'EdDSA', typ: TOKEN_TYPES.cron, kid: k.kid },
    k.privateKey,
  );
  return { token, claims };
}

export async function mintQueueStamp(
  job: { id: string; type: string },
  keys: MachineTokenKeys,
  opts: { now?: number } = {},
): Promise<Minted<QueueStampClaims>> {
  const k = requireKeys(keys);
  const claims: QueueStampClaims = {
    iss: k.issuer,
    jobId: job.id,
    jobType: job.type,
    iat: nowSeconds(opts.now),
  };
  const token = await sign(claims, { alg: 'HS256', typ: TOKEN_TYPES.queue }, k.queueStampKey);
  return { token, claims };
}
