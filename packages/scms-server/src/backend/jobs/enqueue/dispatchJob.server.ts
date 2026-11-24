import { getConfig } from '../../../app-config.server.js';
import { createHandshakeToken } from '../../sign.handshake.server.js';
import { loadMachineTokenKeys } from '../../machine-tokens/keys.server.js';
import { mintQueueStamp } from '../../machine-tokens/mint.server.js';
import { MachineTokensNotConfigured } from '../../machine-tokens/types.js';
import { queueMessageFormat } from '../profiles/formats.js';
import { sendJobMessage } from './pgmq/jobQueue.server.js';
import type { JobQueueMessage, JobQueueSendResult } from './pgmq/types.js';

const HANDSHAKE_EXPIRY_SECONDS = 4 * 60 * 60;

/**
 * Enqueue a job message onto the pgmq job queue.
 *
 * The drain wake is fired by Postgres itself — a pg_net AFTER INSERT trigger on
 * pgmq.q_job calls POST /v1/jobs/push-to-drain (migration 20260616190000), with
 * pg_cron as a 30-second backup — so the app does not self-call
 * push-to-drain after enqueue.
 */
export async function dispatchJob(message: JobQueueMessage) {
  return sendJobMessage(message, { idempotencyKey: message.job_id });
}

/**
 * Mint a queue stamp or a legacy handshake for a job and dispatch it. Shared by every
 * enqueue/promote path (enqueueAndDispatchJob, promoteAndDispatchJob, promoteScheduledJobs, the
 * ee/sites scheduler and the admin redispatch), so they all write the same message.
 *
 * `api.machineTokenFormats.queue` decides: `stamp` writes a queue stamp, which proves
 * only that the SCMS wrote the message and never expires (it throws `MachineTokensNotConfigured`,
 * sending nothing, without `api.machineTokens`); `legacy` (the default) writes a 4 h handshake as
 * before. The consumer accepts either, whatever the flag says.
 */
export async function dispatchJobWithHandshake(job: {
  id: string;
  job_type: string;
}): Promise<JobQueueSendResult> {
  const config = await getConfig();
  if (queueMessageFormat(config) === 'stamp') {
    const keys = await loadMachineTokenKeys(config);
    if (!keys) throw new MachineTokensNotConfigured();
    const { token } = await mintQueueStamp({ id: job.id, type: job.job_type }, keys);
    return dispatchJob({ job_id: job.id, job_type: job.job_type, stamp: token });
  }
  const handshake = createHandshakeToken(
    job.id,
    job.job_type,
    config.api.handshakeIssuer,
    config.api.handshakeSigningSecret,
    Math.floor(Date.now() / 1000) + HANDSHAKE_EXPIRY_SECONDS,
  );
  return dispatchJob({ job_id: job.id, job_type: job.job_type, handshake });
}
