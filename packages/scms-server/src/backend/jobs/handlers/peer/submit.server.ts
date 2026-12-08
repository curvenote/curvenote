import type { CreateJob } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import { z } from 'zod';
import type { Context } from '../../../context.server.js';
import { receiverOriginFor } from '../../../peer/sender/receiverOrigin.server.js';
import { createScmsSender } from '../../../peer/sender/sender.server.js';
import { sentInput } from '../../../peer/sender/sentInput.js';
import type { StorageBackend } from '../../../storage/backend.server.js';
import { getAppExtensions } from '../../../../extensions/registry.server.js';
import { dbUpdateJob } from '../db.server.js';
import { giveUp, markSent, retryLater, type SendJob } from './attempts.server.js';
import { nextSendStep } from './outcome.js';
import { preparedBody } from './prepared.server.js';
import { closeAsNotSent, sendTarget, versionSiteContext } from './target.server.js';

const PayloadSchema = z.object({
  submission_version_id: z.string().min(1),
  attempt: z.number().int().min(1),
});

const NOT_SET_UP = "Sending to the partner isn't set up";

async function send(job: SendJob): Promise<string> {
  const { ctx, target } = job;
  const origin = receiverOriginFor(ctx.$config, target.site);
  const sender = createScmsSender(ctx, target.site, target.workflow);
  if (!origin || !sender) {
    await closeAsNotSent(target, NOT_SET_UP);
    return NOT_SET_UP;
  }
  const prepared = await preparedBody(job, origin);
  if (!prepared.ok) {
    return prepared.message;
  }
  const outcome = await sender.submit(sentInput(prepared.row));
  const step = nextSendStep(outcome, { attempt: job.attempt, origin });
  if (step.kind === 'retry') {
    return retryLater(job, prepared.row.id, step.delayMs);
  }
  if (step.kind === 'give-up') {
    return giveUp(job, step.note);
  }
  return markSent(job, prepared.row.id);
}

export async function peerSubmitHandler(ctx: Context, data: CreateJob, storage?: StorageBackend) {
  const { submission_version_id, attempt } = PayloadSchema.parse(data.payload);
  const siteCtx = await versionSiteContext(ctx, submission_version_id);
  const target = await sendTarget(siteCtx, getAppExtensions(), submission_version_id);
  if (!target) {
    return dbUpdateJob(data.id, {
      status: JobStatus.FAILED,
      message: `${siteCtx.site.name} sends to no partner`,
    });
  }
  const job = { ctx, target, attempt, invokedById: data.invoked_by_id, storage };
  const message = await send(job);
  return dbUpdateJob(data.id, { status: JobStatus.COMPLETED, message });
}
