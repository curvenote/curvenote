import {
  resolvePeerSender,
  type PeerSitesExtension,
  type StepRefusal,
  type Workflow,
} from '@curvenote/scms-core';
import { KnownJobTypes } from '@curvenote/scms-core/server';
import { uuidv7 } from 'uuidv7';
import type { SiteContext } from '../../../context.site.server.js';
import { receiverOriginFor } from '../../../peer/sender/receiverOrigin.server.js';
import { enqueueAndDispatchJob } from '../../enqueue/enqueueAndDispatchJob.server.js';
import { closeAsNotSent, sendTarget } from './target.server.js';

const NOT_QUEUED = "Couldn't queue the send";

const NOT_SET_UP = "Sending isn't set up on this workspace yet. Your draft is saved.";

export function peerSendRefusal(
  ctx: SiteContext,
  extensions: PeerSitesExtension[],
  workflow: Workflow,
): StepRefusal | null {
  const site = resolvePeerSender(ctx.$config, extensions, ctx.site.name);
  if (!site) {
    return null;
  }
  const origin = receiverOriginFor(ctx.$config, site);
  const canMarkNotSent = workflow.transitions.some((t) => t.name === site.notSentTransition);
  if (origin && canMarkNotSent) {
    return null;
  }
  return { ok: false, message: site.notSetUpMessage ?? NOT_SET_UP };
}

async function markNotQueued(
  ctx: SiteContext,
  extensions: PeerSitesExtension[],
  submissionVersionId: string,
) {
  try {
    const target = await sendTarget(ctx, extensions, submissionVersionId);
    if (target) {
      await closeAsNotSent(target, NOT_QUEUED);
    }
  } catch (error) {
    console.error('[startPeerSend] could not mark the version not sent', {
      submission_version_id: submissionVersionId,
      error,
    });
  }
}

export async function startPeerSend(
  ctx: SiteContext,
  extensions: PeerSitesExtension[],
  submissionVersionId: string,
): Promise<void> {
  if (!resolvePeerSender(ctx.$config, extensions, ctx.site.name)) {
    return;
  }
  try {
    await enqueueAndDispatchJob({
      job_id: uuidv7(),
      job_type: KnownJobTypes.PEER_SUBMIT,
      payload: { submission_version_id: submissionVersionId, attempt: 1 },
      invoked_by_id: ctx.$config.api.submissionsServiceAccount.id,
    });
  } catch (error) {
    console.error('[startPeerSend] could not queue the send', {
      submission_version_id: submissionVersionId,
      error,
    });
    await markNotQueued(ctx, extensions, submissionVersionId);
  }
}
