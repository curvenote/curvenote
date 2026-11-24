/**
 * Scoped machine tokens: the three token types, their claims, and the token profile a
 * job type declares for its worker. Types and constants only; `@curvenote/scms-server` mints and
 * verifies them (`machine-tokens/`).
 */
import { job, machine } from '../scopes.js';

/** The JOSE `typ` of each token type. A verifier accepts exactly one. */
export const TOKEN_TYPES = {
  queue: 'scms-queue+jwt',
  job: 'scms-job+jwt',
  cron: 'scms-cron+jwt',
} as const;

export type JobDetail = { type: 'job'; id: string; actions: string[] };
export type WorkVersionDetail = { type: 'work_version'; id: string; actions: string[] };
export type SubmissionDetail = {
  type: 'submission';
  id: string;
  actions: string[];
  states?: string[];
};
export type UploadDetail = { type: 'upload'; cdn: string; key_prefix: string; actions: string[] };
export type CheckRunDetail = { type: 'check_run'; id: string; actions: string[] };
export type EndpointDetail = { type: 'endpoint'; method: string; path: string; actions: string[] };
export type AuthorizationDetail =
  JobDetail | WorkVersionDetail | SubmissionDetail | UploadDetail | CheckRunDetail | EndpointDetail;

/** Detail type → action → scope. An action not in this table gives no grant. */
export const ACTION_SCOPES = {
  job: { read: job.read, update: job.update },
  work_version: {
    'files:write': machine.workVersionFilesWrite,
    'contains:write': machine.workVersionContainsWrite,
  },
  upload: { stage: machine.uploadsStage, commit: machine.uploadsCommit },
  submission: { 'status:write': machine.submissionStatusWrite },
  check_run: { 'pdf-stored:write': machine.checkRunPdfStoredWrite },
  endpoint: { invoke: machine.endpointsInvoke },
} as const satisfies Record<AuthorizationDetail['type'], Record<string, string>>;

/** Header `{ alg: 'HS256', typ: 'scms-queue+jwt' }`. No `exp` and no `aud`. */
export type QueueStampClaims = { iss: string; jobId: string; jobType: string; iat: number };

/** Header `{ alg: 'EdDSA', typ: 'scms-job+jwt', kid }`. */
export type JobTokenClaims = {
  iss: string;
  aud: string;
  /** The user the job was invoked by. */
  sub: string;
  act: { sub: `job:${string}`; client: string; job_type: string };
  jti: string;
  ver: number;
  iat: number;
  /**
   * When the first token of this renewal chain was issued (equal to `iat` at mint). A renewal
   * keeps it, and never issues a token that expires after `orig_iat + profile.maxTotalSeconds`.
   */
  orig_iat: number;
  exp: number;
  authorization_details: AuthorizationDetail[];
};

/** Header `{ alg: 'EdDSA', typ: 'scms-cron+jwt', kid }`; `exp = iat + 900`. */
export type CronTokenClaims = {
  iss: string;
  aud: string;
  jti: string;
  iat: number;
  exp: number;
  authorization_details: [EndpointDetail];
};

/** What a profile reads to name the resources a job token reaches. Built by the handler at dispatch. */
export type ProfileJob = {
  id: string;
  type: string;
  invokedBy: string;
  workId?: string;
  workVersionId?: string;
  submissionId?: string;
  siteId?: string;
  upload?: { cdn: string; keyPrefix: string };
  runId?: string;
  states?: string[];
};

/** The whole of what one job type's worker may do. */
export type TokenProfile = {
  jobType: string;
  client: string;
  ttlSeconds: number;
  renewable: boolean;
  /**
   * The longest a renewal chain may run: no renewed token expires after its first token's `iat`
   * plus this. At least `ttlSeconds`, at most 30 days; default 24 hours.
   */
  maxTotalSeconds?: number;
  details(job: ProfileJob): AuthorizationDetail[];
};
