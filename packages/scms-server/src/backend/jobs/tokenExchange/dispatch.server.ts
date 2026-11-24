/**
 * How a worker job's credential travels, for every handler that publishes a worker
 * message. `api.platformIdentity.dispatch[jobType]`:
 *
 * - `bearer` (the default, today): the `handshake` attribute only.
 * - `both`: the handshake and `tokenExchange: 'v1'`; the worker tries the exchange first.
 * - `exchange`: `tokenExchange: 'v1'` only. No bearer is minted, so none is in Pub/Sub, in the
 *   worker's request logs or in a dead letter.
 *
 * In `both` and `exchange` the message also carries `tokenExchangeNonce`: a random nonce made
 * for this dispatch, which the exchange asks for. The job stores only its SHA-256.
 *
 * In `both` and `exchange` the dispatch first runs the checks a scoped mint runs (the invoker may
 * delegate the profile) and writes `Job.token_details`: the profile's details for this job at the
 * job's `token_version`. The exchange mints exactly those, never details computed from its request.
 */
import type { JobRegistration, ProfileJob, TokenProfile } from '@curvenote/scms-core';
import type { Context } from '../../context.server.js';
import {
  PlatformIdentityConfigError,
  platformIdentityConfig,
} from '../../machine-tokens/platformIdentity.server.js';
import { isJobTokenDetails } from '../../machine-tokens/details.js';
import { getPrismaClient } from '../../prisma.server.js';
import { jobTokenFormat } from '../profiles/formats.js';
import { assertJobMayDelegate } from '../profiles/issue.server.js';
import { exchangeNonceHash, newExchangeNonce, type StoredTokenDetails } from './tokenDetails.js';

export type TokenDispatchMode = 'bearer' | 'both' | 'exchange';

export type WorkerTokenAttributes = {
  handshake?: string;
  tokenExchange?: 'v1';
  /** The dispatch's nonce, which the worker sends to the exchange (stored only hashed). */
  tokenExchangeNonce?: string;
};

const warned = new Set<string>();

function warnOnce(jobType: string, mode: TokenDispatchMode, reason: string) {
  if (warned.has(jobType)) return;
  warned.add(jobType);
  console.warn(
    `[token-dispatch] api.platformIdentity.dispatch.${jobType} is ${mode}, but ${reason}: using bearer`,
  );
}

/** The mode as configured: `both` or `exchange`, else `bearer` (missing or anything else). */
function configuredMode(config: AppConfig, jobType: string): TokenDispatchMode {
  const block = (config as { api?: { platformIdentity?: { dispatch?: unknown } } }).api
    ?.platformIdentity?.dispatch;
  if (!block || typeof block !== 'object' || Array.isArray(block)) return 'bearer';
  if (!Object.prototype.hasOwnProperty.call(block, jobType)) return 'bearer';
  const mode = (block as Record<string, unknown>)[jobType];
  return mode === 'both' || mode === 'exchange' ? mode : 'bearer';
}

/**
 * `bearer` unless `api.platformIdentity` is on and valid, `jobTokenFormat(config, jobType)` is
 * `scoped`, and some worker rule lists `jobType`. A configured `both` or `exchange` that fails
 * this reads `bearer` and warns once per process naming the job type. Never throws.
 */
export function tokenDispatchMode(
  config: AppConfig,
  jobType: string,
  extensionJobs: JobRegistration[] = [],
): TokenDispatchMode {
  const mode = configuredMode(config, jobType);
  if (mode === 'bearer') return 'bearer';
  let identity;
  try {
    identity = platformIdentityConfig(config);
  } catch (error) {
    const detail = error instanceof PlatformIdentityConfigError ? error.message : 'invalid';
    warnOnce(jobType, mode, `api.platformIdentity is invalid (${detail})`);
    return 'bearer';
  }
  if (!identity) {
    warnOnce(jobType, mode, 'api.platformIdentity is off (no audiences or workers)');
    return 'bearer';
  }
  if (jobTokenFormat(config, jobType, extensionJobs) !== 'scoped') {
    warnOnce(jobType, mode, `api.machineTokenFormats.jobs.${jobType} is not scoped`);
    return 'bearer';
  }
  if (!identity.workers.some((worker) => worker.jobTypes.includes(jobType))) {
    warnOnce(jobType, mode, `no api.platformIdentity.workers rule lists ${jobType}`);
    return 'bearer';
  }
  return mode;
}

/** Tests only: forget which job types have been warned about. */
export function resetTokenDispatchWarnings(): void {
  warned.clear();
}

/**
 * The token attributes of a worker message. bearer: `{ handshake: await mintBearer() }`, exactly
 * as before. both: `{ handshake, tokenExchange: 'v1', tokenExchangeNonce }`. exchange:
 * `{ tokenExchange: 'v1', tokenExchangeNonce }` and `mintBearer` is never called. In both and exchange, `assertJobMayDelegate` runs first (throwing
 * `JobCredentialRefused`, so nothing is published) and then `Job.token_details` is written, before
 * any bearer is minted.
 */
export async function dispatchTokenAttributes(args: {
  ctx: Context;
  extensionJobs?: JobRegistration[];
  profile: TokenProfile;
  profileJob: ProfileJob;
  mintBearer: () => Promise<string>;
}): Promise<WorkerTokenAttributes> {
  const { ctx, profile, profileJob, mintBearer } = args;
  const mode = tokenDispatchMode(ctx.$config, profileJob.type, args.extensionJobs ?? []);
  if (mode === 'bearer') return { handshake: await mintBearer() };

  const { tokenVersion } = await assertJobMayDelegate(ctx, profileJob, profile);
  const authorization_details = profile.details(profileJob);
  if (!isJobTokenDetails(authorization_details)) {
    throw new Error(
      `Token profile for ${profile.jobType} gave an invalid authorization detail for job ${profileJob.id}`,
    );
  }
  // A nonce for this dispatch; the job keeps its hash, the message carries the nonce
  const nonce = newExchangeNonce();
  const token_details: StoredTokenDetails = {
    ver: tokenVersion,
    authorization_details,
    nonce_sha256: exchangeNonceHash(nonce),
  };
  const prisma = await getPrismaClient();
  await prisma.job.update({
    where: { id: profileJob.id },
    data: { token_details: token_details as unknown as object },
  });
  console.info(
    '[token-dispatch] token_details written',
    JSON.stringify({
      job_id: profileJob.id,
      job_type: profileJob.type,
      mode,
      ver: tokenVersion,
    }),
  );
  if (mode === 'both') {
    return { handshake: await mintBearer(), tokenExchange: 'v1', tokenExchangeNonce: nonce };
  }
  return { tokenExchange: 'v1', tokenExchangeNonce: nonce };
}
