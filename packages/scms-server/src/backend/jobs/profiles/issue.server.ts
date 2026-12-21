/**
 * `issueJobCredential`: the one function a handler mints its worker's credential with.
 *
 * The job type's format flag (`api.machineTokenFormats.jobs`, default `legacy`) decides what is
 * minted: under `legacy` the handshake `createHandshakeToken` makes today, exactly as before; under
 * `scoped` a job token (`mintJobToken`) at the job row's `token_version`.
 *
 * Delegation is checked in both formats, against the job as its database row has
 * it: the row's type and invoker must be the job's, the invoker must not be the submissions service
 * account nor a disabled or pending account, and the invoker, as the
 * database has them, must hold what each detail of the profile stands for, on resources the
 * database says belong to the job's work or site (`checkDelegation` with `dbDelegationFacts`). Under `legacy` a refusal is one
 * `[job-delegation] would refuse` line and the mint goes on (an error while checking is one
 * `[job-delegation] error` line); under `scoped` it throws `JobCredentialRefused`.
 *
 * Nothing here logs a token: a mint under `scoped` writes `[job-token] minted` with the job id, job
 * type and `jti`.
 */
import type { ProfileJob, TokenProfile } from '@curvenote/scms-core';
import { anonymousPrincipal, principalForUser } from '../../authz/principal.server.js';
import { getUserById, type Context } from '../../context.server.js';
import { loadMachineTokenKeys } from '../../machine-tokens/keys.server.js';
import { mintJobToken } from '../../machine-tokens/mint.server.js';
import { MachineTokensNotConfigured } from '../../machine-tokens/types.js';
import { getPrismaClient } from '../../prisma.server.js';
import { createHandshakeToken } from '../../sign.handshake.server.js';
import { checkDelegation } from './delegation.js';
import { dbDelegationFacts } from './delegationFacts.server.js';
import { knownBucketLookup } from '../../storage/backend.server.js';
import { inactiveAccountState } from '../../inactiveAccount.server.js';
import { jobTokenFormatFlag } from './formats.js';

export type IssuedJobCredential = {
  token: string;
  format: 'legacy' | 'scoped';
  /** The job token's `jti` (scoped only). */
  jti?: string;
  /** Seconds since the epoch. */
  expiresAt: number;
};

export type JobCredentialRefusal =
  | 'service_account'
  | 'delegation'
  | 'no_profile'
  | 'profile_mismatch'
  | 'job_mismatch'
  | 'invoker_inactive';

/** Why no credential was issued. The message names the missing scope for `delegation`; never a token. */
export class JobCredentialRefused extends Error {
  readonly reason: JobCredentialRefusal;

  constructor(reason: JobCredentialRefusal, message: string) {
    super(message);
    this.name = 'JobCredentialRefused';
    this.reason = reason;
  }
}

type JobRow = {
  id: string;
  job_type: string;
  invoked_by_id: string | null;
  token_version: number;
};

async function dbJobRow(jobId: string): Promise<JobRow | null> {
  const prisma = await getPrismaClient();
  return prisma.job.findUnique({
    where: { id: jobId },
    select: { id: true, job_type: true, invoked_by_id: true, token_version: true },
  });
}

/** The first reason this job may not delegate its profile, or null when it may. */
async function delegationRefusal(
  ctx: Context,
  job: ProfileJob,
  profile: TokenProfile,
  row: JobRow | null,
): Promise<JobCredentialRefused | null> {
  if (!row || row.job_type !== job.type || row.invoked_by_id !== job.invokedBy) {
    return new JobCredentialRefused(
      'job_mismatch',
      `Job ${job.id}: the job's row does not name type ${job.type} invoked by this user`,
    );
  }
  const serviceAccountId = ctx.$config?.api?.submissionsServiceAccount?.id;
  if (serviceAccountId && job.invokedBy === serviceAccountId) {
    return new JobCredentialRefused(
      'service_account',
      `Job ${job.id}: the submissions service account delegates nothing; a job token names a person`,
    );
  }
  const invoker = job.invokedBy ? await getUserById(job.invokedBy) : null;
  // A disabled, pending or not-yet-approved account delegates nothing, whatever roles it
  // still holds
  const invokerState = invoker ? inactiveAccountState(invoker) : undefined;
  if (invokerState) {
    return new JobCredentialRefused(
      'invoker_inactive',
      `Job ${job.id}: the invoker's account is ${invokerState}`,
    );
  }
  const principal = invoker ? principalForUser(invoker) : anonymousPrincipal();
  // An upload detail's cdn is matched to the versions' by the bucket it serves
  const buckets = knownBucketLookup(ctx.$config?.api?.knownBucketInfoMap ?? ({} as never));
  const facts = dbDelegationFacts({ bucketOf: buckets.knownBucketFromCDN });
  const decision = await checkDelegation(principal, profile, job, facts);
  if (!decision.allowed) {
    return new JobCredentialRefused('delegation', `Job ${job.id}: ${decision.reason}`);
  }
  return null;
}

function logDelegation(event: string, job: ProfileJob, detail: Record<string, unknown>) {
  console.warn(
    `[job-delegation] ${event}`,
    JSON.stringify({ job_id: job.id, job_type: job.type, ...detail }),
  );
}

/**
 * The checks a scoped mint runs, without minting: the profile is the job's type's, the
 * job's row names its type and invoker, the invoker is not the submissions service account, and
 * the invoker may delegate every detail of the profile (`checkDelegation` with
 * `dbDelegationFacts`). Throws `JobCredentialRefused` as `issueJobCredential` does under `scoped`;
 * returns the row's `token_version`. For a dispatch whose worker exchanges for its token, so no
 * bearer is minted at dispatch.
 */
export async function assertJobMayDelegate(
  ctx: Context,
  job: ProfileJob,
  profile: TokenProfile | null | undefined,
): Promise<{ tokenVersion: number }> {
  if (!profile) {
    throw new JobCredentialRefused('no_profile', `Job type ${job.type} has no token profile`);
  }
  if (profile.jobType !== job.type) {
    throw new JobCredentialRefused(
      'profile_mismatch',
      `The token profile for ${profile.jobType} cannot issue a credential for ${job.type}`,
    );
  }
  const row = await dbJobRow(job.id);
  const refusal = await delegationRefusal(ctx, job, profile, row);
  if (refusal) throw refusal;
  return { tokenVersion: row!.token_version };
}

/**
 * The credential a handler hands its worker for `job`. `profile` is the job type's token profile
 * (`profileFor`); `opts.legacyExpiry` (seconds) is the legacy handshake's `exp`, default an hour.
 * Throws `JobCredentialRefused` with no profile or one for another type (every format), and under
 * `scoped` when delegation refuses; `MachineTokensNotConfigured` under `scoped` without
 * `api.machineTokens`.
 */
export async function issueJobCredential(
  ctx: Context,
  job: ProfileJob,
  profile: TokenProfile | null | undefined,
  opts: { legacyExpiry?: number } = {},
): Promise<IssuedJobCredential> {
  if (!profile) {
    throw new JobCredentialRefused('no_profile', `Job type ${job.type} has no token profile`);
  }
  if (profile.jobType !== job.type) {
    throw new JobCredentialRefused(
      'profile_mismatch',
      `The token profile for ${profile.jobType} cannot issue a credential for ${job.type}`,
    );
  }
  const format = jobTokenFormatFlag(ctx.$config, job.type);

  if (format === 'legacy') {
    try {
      const refusal = await delegationRefusal(ctx, job, profile, await dbJobRow(job.id));
      if (refusal) {
        logDelegation('would refuse', job, { reason: refusal.reason, detail: refusal.message });
      }
    } catch (err) {
      logDelegation('error', job, { error: err instanceof Error ? err.name : 'unknown' });
    }
    const api = ctx.$config.api;
    const expiresAt = opts.legacyExpiry ?? Math.floor(Date.now() / 1000) + 60 * 60;
    const token = createHandshakeToken(
      job.id,
      job.type,
      api.handshakeIssuer,
      api.handshakeSigningSecret,
      expiresAt,
    );
    return { token, format, expiresAt };
  }

  const row = await dbJobRow(job.id);
  const refusal = await delegationRefusal(ctx, job, profile, row);
  if (refusal) throw refusal;
  const keys = await loadMachineTokenKeys(ctx.$config);
  if (!keys) throw new MachineTokensNotConfigured();
  const { token, claims } = await mintJobToken(
    { ...job, tokenVersion: row!.token_version },
    profile,
    keys,
  );
  console.info(
    '[job-token] minted',
    JSON.stringify({ job_id: job.id, job_type: job.type, jti: claims.jti }),
  );
  return { token, format, jti: claims.jti, expiresAt: claims.exp };
}
