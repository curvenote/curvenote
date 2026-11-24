import type { Context } from '../../context.server.js';
import type { CreateJob, ProfileJob } from '@curvenote/scms-core';
import { startCheckProcessingService } from '../processing/index.js';
import { CORE_TOKEN_PROFILES } from '../profiles/core.js';
import { JobCredentialRefused, issueJobCredential } from '../profiles/issue.server.js';
import { MachineTokensNotConfigured } from '../../machine-tokens/types.js';
import { dispatchTokenAttributes } from '../tokenExchange/dispatch.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { JobStatus } from '@curvenote/scms-db';
import { dbStartJob } from './db.server.js';
import { workerJobUrl } from '../workerJobUrl.server.js';

/**
 * Attributes the handler sets itself, normalised (lower case, no `-` or `_`). A payload key that
 * normalises to one of them (`Handshake`, `JOB_URL`, `jobUrl`, `job-id`, `TOKEN_EXCHANGE`,
 * `tokenExchangeNonce`) is dropped from the attributes and from the message data's payload copy,
 * so the handler's values win.
 */
const RESERVED_ATTRIBUTES = new Set([
  'handshake',
  'joburl',
  'jobid',
  'tokenexchange',
  'tokenexchangenonce',
]);

function isReservedKey(key: string): boolean {
  return RESERVED_ATTRIBUTES.has(key.toLowerCase().replace(/[-_]/g, ''));
}

/** The payload without reserved keys; each dropped key is logged by name, never its value. */
function withoutReservedKeys(
  payload: Record<string, unknown> | undefined,
  jobId: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload ?? {})) {
    if (isReservedKey(key)) {
      console.warn('[check] payload key ignored', { key, job_id: jobId });
      continue;
    }
    out[key] = value;
  }
  return out;
}

/**
 * The CHECK profile job, from the job's database row: its invoker is the row's, never
 * the dispatch data's. No row (a direct dispatch that creates it below) or no invoker → invokedBy ''
 * (no person: refused under `scoped`).
 */
async function checkProfileJob(id: string, jobType: string): Promise<ProfileJob> {
  const prisma = await getPrismaClient();
  const row = await prisma.job.findUnique({
    where: { id },
    select: { id: true, invoked_by_id: true },
  });
  return { id, type: jobType, invokedBy: row?.invoked_by_id ?? '' };
}

/**
 * CHECK: publishes the job for an external check worker with the credential
 * `issueJobCredential` gives (CHECK's job-only profile; a legacy handshake under the default
 * `api.machineTokenFormats.jobs.CHECK: legacy`). No product code creates CHECK jobs. A refusal under
 * `scoped` throws before anything is published, so the job fails with its message; any other error
 * (a database error reading the job row included) is a 422 "Unable to publish job to pub/sub".
 */
export async function checkHandler(ctx: Context, data: CreateJob) {
  const { id, job_type, payload } = data;
  const profile = CORE_TOKEN_PROFILES.CHECK;
  try {
    const profileJob = await checkProfileJob(id, job_type);
    // The handshake attribute (bearer, the default), or tokenExchange (both, exchange)
    const tokenAttributes = await dispatchTokenAttributes({
      ctx,
      profile,
      profileJob,
      mintBearer: async () => (await issueJobCredential(ctx, profileJob, profile)).token,
    });
    const job_url = workerJobUrl(ctx, `/jobs/${id}`);
    // Besides job_type, remaining payload is passed directly to pub/sub queue and validated later.
    // It never replaces the handshake, job_url or job_id the worker calls back with.
    const payloadAttributes = withoutReservedKeys(payload as Record<string, unknown>, id);
    await startCheckProcessingService(
      {
        ...(payloadAttributes as Record<string, string>),
        ...tokenAttributes,
        job_url,
        job_id: id,
      },
      {
        job_id: id,
        job_type,
        payload: payloadAttributes,
      },
    );
    return dbStartJob({ ...data, status: JobStatus.RUNNING });
  } catch (error) {
    // A credential refusal keeps its own message as the job's failure; anything else,
    // a database error included, is the 422 it always was
    if (error instanceof JobCredentialRefused || error instanceof MachineTokensNotConfigured) {
      throw error;
    }
    console.error(error);
    const statusText = 'Unable to publish job to pub/sub';
    console.error('422', statusText);
    throw new Response(null, { status: 422, statusText });
  }
}

export async function checkCLIHandler(ctx: Context, data: CreateJob) {
  const prisma = await getPrismaClient();
  const existing = await prisma.job.findUnique({ where: { id: data.id } });
  if (existing) {
    // Row created at POST /v1/jobs; CLI updates status via PATCH (API token, not queue).
    return existing;
  }
  return dbStartJob(data);
}
