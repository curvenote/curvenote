import type { Workflow } from '@curvenote/scms-core';
import type { Prisma } from '@curvenote/scms-db';
import type { TransitionResult, WorkflowPort } from '@curvenote/scms-peer';
import { REVISE_TRANSITION } from '@curvenote/submission-receiver';
import { applyPeerStatus } from '../status.server.js';
import { latestReceivedStatus, latestReceivedVersion } from './latest.server.js';

type Revise = { workflow: Workflow; tx?: Prisma.TransactionClient };

async function checkRevise({ workflow, tx }: Revise, bId: string): Promise<TransitionResult> {
  const revise = workflow.transitions.find((transition) => transition.name === REVISE_TRANSITION);
  if (!revise) {
    return { ok: false, reason: 'unknown-transition' };
  }
  const state = await latestReceivedStatus(bId, tx);
  if (state === null) {
    return { ok: false, reason: 'wrong-state' };
  }
  if (revise.sourceStateName !== null && revise.sourceStateName !== state) {
    return { ok: false, reason: 'wrong-state' };
  }
  return { ok: true, state: revise.targetStateName };
}

export function createDbReceiverWorkflow(
  workflow: Workflow,
  actorId?: string,
  tx?: Prisma.TransactionClient,
): WorkflowPort {
  return {
    start: () => Promise.resolve(workflow.initialState),
    state: (bId) => latestReceivedStatus(bId, tx),
    async transition(bId, name, context) {
      if (name === REVISE_TRANSITION) {
        return checkRevise({ workflow, tx }, bId);
      }
      const latest = await latestReceivedVersion(bId, tx);
      if (!latest) {
        return { ok: false, reason: 'wrong-state' };
      }
      return applyPeerStatus(latest.submissionVersionId, {
        workflow,
        transitionName: name,
        context,
        actorId,
        tx,
      });
    },
  };
}
