import { getConfig } from '../../../app-config.server.js';
import { verifyHandshakeToken } from '../../sign.handshake.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { loadMachineTokenKeys } from '../../machine-tokens/keys.server.js';
import { verifyQueueStamp } from '../../machine-tokens/verify.server.js';
import type { JobQueueDeliveryMetadata, JobQueueMessage } from '../enqueue/pgmq/types.js';
import { MAX_JOB_QUEUE_DELIVERY_ATTEMPTS } from '../jobQueueConstants.server.js';
import { handleTransportFailure } from './handleTransportFailure.server.js';
import { runHandler, type RunHandlerOptions } from './runHandler.server.js';

export { MAX_JOB_QUEUE_DELIVERY_ATTEMPTS } from '../jobQueueConstants.server.js';

export type ProcessJobMessageOptions = Omit<RunHandlerOptions, 'handshakeJob'>;

type MessageFormat = 'stamp' | 'legacy';

async function invalidStamp(jobId: string, lastError: string): Promise<false> {
  console.error('[processJobMessage] invalid queue stamp — permanent failure', {
    job_id: jobId,
    format: 'stamp',
    last_error: lastError,
  });
  await handleTransportFailure(jobId, {
    reason: 'invalid_stamp',
    source: 'dead_letter',
    last_error: lastError,
  });
  return false;
}

/** A queue stamp binds the message to its job id and type. Never logs the stamp. */
async function verifyStampedMessage(
  message: JobQueueMessage & { stamp: string },
  config: AppConfig,
): Promise<boolean> {
  const keys = await loadMachineTokenKeys(config);
  if (!keys) {
    return invalidStamp(
      message.job_id,
      'Queue stamp received but api.machineTokens is not configured',
    );
  }
  const verified = await verifyQueueStamp(message.stamp, keys, message);
  if (!verified.ok) {
    return invalidStamp(message.job_id, `Invalid queue stamp (${verified.failure})`);
  }
  return true;
}

/** The legacy handshake branch. */
async function verifyHandshakeMessage(
  message: JobQueueMessage & { handshake: string },
  config: AppConfig,
): Promise<boolean> {
  let claims: { jobId?: string; aud?: string };
  try {
    claims = verifyHandshakeToken(
      message.handshake,
      config.api.handshakeIssuer,
      config.api.handshakeSigningSecret,
    );
  } catch {
    console.error('[processJobMessage] invalid handshake — permanent failure', {
      job_id: message.job_id,
      format: 'legacy',
    });
    await handleTransportFailure(message.job_id, {
      reason: 'invalid_handshake',
      source: 'dead_letter',
      last_error: 'Invalid handshake token',
    });
    return false;
  }

  if (claims.jobId !== message.job_id) {
    console.error('[processJobMessage] handshake jobId mismatch — permanent failure', {
      claim_job_id: claims.jobId,
      message_job_id: message.job_id,
      format: 'legacy',
    });
    await handleTransportFailure(message.job_id, {
      reason: 'invalid_handshake',
      source: 'dead_letter',
      last_error: 'Handshake jobId does not match message job_id',
    });
    return false;
  }

  if (claims.aud !== message.job_type) {
    console.error('[processJobMessage] handshake aud mismatch — permanent failure', {
      claim_aud: claims.aud,
      message_job_type: message.job_type,
      format: 'legacy',
    });
    await handleTransportFailure(message.job_id, {
      reason: 'invalid_handshake',
      source: 'dead_letter',
      last_error: 'Handshake aud does not match message job_type',
    });
    return false;
  }
  return true;
}

/**
 * Verify the message's queue stamp (or, for a message without one, its legacy handshake), then
 * run the job handler. A stamp decides when both are present. Auth failures are permanent (no
 * retry). Handler throws retry until max attempts. Whether the job runs is still the row's
 * decision: `runHandler` runs only a QUEUED row, whatever the message carries.
 */
export async function processJobMessage(
  message: JobQueueMessage,
  metadata: JobQueueDeliveryMetadata,
  options?: ProcessJobMessageOptions,
): Promise<void> {
  const config = await getConfig();
  const format: MessageFormat | null =
    typeof message.stamp === 'string'
      ? 'stamp'
      : typeof message.handshake === 'string'
        ? 'legacy'
        : null;

  console.log('[processJobMessage] received', {
    job_id: message.job_id,
    job_type: message.job_type,
    format,
    deliveryCount: metadata.deliveryCount,
    messageId: metadata.messageId,
    queueName: 'job',
  });

  let verified: boolean;
  if (format === 'stamp') {
    verified = await verifyStampedMessage(message as JobQueueMessage & { stamp: string }, config);
  } else if (format === 'legacy') {
    verified = await verifyHandshakeMessage(
      message as JobQueueMessage & { handshake: string },
      config,
    );
  } else {
    verified = await invalidStamp(message.job_id, 'Queue message carries no stamp or handshake');
  }
  if (!verified) return;

  const prisma = await getPrismaClient();
  const jobRow = await prisma.job.findUnique({ where: { id: message.job_id } });
  if (jobRow && jobRow.job_type !== message.job_type) {
    console.error('[processJobMessage] job row type mismatch — permanent failure', {
      row_job_type: jobRow.job_type,
      message_job_type: message.job_type,
      format,
    });
    await handleTransportFailure(message.job_id, {
      reason: format === 'stamp' ? 'invalid_stamp' : 'invalid_handshake',
      source: 'dead_letter',
      last_error: 'Job row job_type does not match message job_type',
    });
    return;
  }

  try {
    await runHandler(message.job_id, {
      handshakeJob: { jobId: message.job_id, jobType: message.job_type },
      ...options,
    });
  } catch (err) {
    const errMessage = err instanceof Error ? err.message : String(err);
    console.error('[processJobMessage] handler threw', {
      job_id: message.job_id,
      format,
      deliveryCount: metadata.deliveryCount,
      errMessage,
    });

    if (metadata.deliveryCount >= MAX_JOB_QUEUE_DELIVERY_ATTEMPTS) {
      await handleTransportFailure(message.job_id, {
        reason: 'transport_exhausted',
        source: 'dead_letter',
        last_error: errMessage,
      });
      return;
    }

    throw err;
  }
}
