/**
 * Scoped machine tokens: the key set, results and job lookup the minters and verifiers
 * share.
 */
import { JobStatus } from '@curvenote/scms-db';

export type MachineTokenKeys = {
  issuer: string;
  audience: string;
  kid: string;
  /** Ed25519. */
  privateKey: CryptoKey;
  /** kid → public key: the current key and `previousPublicKeys`. */
  verifyKeys: ReadonlyMap<string, CryptoKey>;
  /** HS256. Signs and verifies queue stamps. */
  queueStampKey: Uint8Array;
  /** HS256, verify only: `previousQueueStampSecrets`, in config order; [] when unset. */
  previousQueueStampKeys: readonly Uint8Array[];
};

/** Thrown by a minter or verifier given no keys (`api.machineTokens` is absent). */
export class MachineTokensNotConfigured extends Error {
  constructor() {
    super('Scoped machine tokens are not configured (api.machineTokens)');
    this.name = 'MachineTokensNotConfigured';
  }
}

/** `api.machineTokens` is set but invalid. The message names config paths, never values. */
export class MachineTokensConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MachineTokensConfigError';
  }
}

export type Minted<C> = { token: string; claims: C };

export type TokenFailure =
  | 'malformed'
  | 'typ'
  | 'alg'
  | 'kid'
  | 'signature'
  | 'iss'
  | 'aud'
  | 'exp'
  | 'iat'
  | 'claims'
  | 'message'
  | 'job'
  | 'job_type'
  | 'status'
  | 'ver'
  | 'renewable'
  | 'narrower'
  | 'max_total'
  | 'owner';

export type Verified<C, P> =
  { ok: true; claims: C; principal: P } | { ok: false; failure: TokenFailure };

export type JobTokenRow = {
  id: string;
  job_type: string;
  status: JobStatus;
  token_version: number;
  /**
   * The account flags of the user who started the job, when the lookup loads them. A token dies
   * with its owner's account: the verifier refuses it when the owner is inactive. Absent or null
   * (an ownerless job, or a lookup that doesn't load the owner) means there is no account to check.
   */
  invoked_by?: { disabled?: boolean; pending?: boolean; ready_for_approval?: boolean } | null;
};
export type JobTokenLookup = { find(jobId: string): Promise<JobTokenRow | null> };

export const CRON_TOKEN_TTL_SECONDS = 900;
export const RENEWAL_GRACE_SECONDS = 300;
export const MAX_JOB_TOKEN_LIFETIME_SECONDS = 86_400;
/** A profile's `maxTotalSeconds` when it names none: a renewal chain runs at most a day. */
export const DEFAULT_JOB_TOKEN_MAX_TOTAL_SECONDS = 86_400;
/** The longest `maxTotalSeconds` a profile may name, and the most a verifier accepts from `orig_iat` to `exp`. */
export const MAX_JOB_TOKEN_TOTAL_SECONDS = 30 * 86_400;
/** A job token works only while its job is queued or running. */
export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = Object.freeze([
  JobStatus.QUEUED,
  JobStatus.RUNNING,
]);
/** Longest compact token any verifier reads. */
export const MAX_TOKEN_LENGTH = 8192;
/** How far ahead of the verifier's clock `iat` may be. */
export const CLOCK_SKEW_SECONDS = 60;
