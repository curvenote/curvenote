import { formatDate } from '@curvenote/common';
import type { Workflow } from '@curvenote/scms-core';
import type { Prisma } from '@curvenote/scms-db';
import type { TransitionContext, TransitionResult, WorkflowPort } from '@curvenote/scms-peer';
import { getPrismaClient } from '../../prisma.server.js';
import { applyPeerStatus } from '../status.server.js';
import { submittedVersions } from './submitted.server.js';

type Order = NonNullable<TransitionContext['order']>;

type Target = { ok: true; submissionVersionId: string } | { ok: false; result: TransitionResult };

class RefusedTransition extends Error {
  constructor(readonly result: TransitionResult) {
    super('refused');
  }
}

async function claimSeq(tx: Prisma.TransactionClient, aRef: string, order: Order): Promise<Target> {
  const [claimed] = await tx.peerSentVersion.updateManyAndReturn({
    where: { submission_id: aRef, version: order.version, last_applied_seq: { lt: order.seq } },
    data: { last_applied_seq: order.seq, date_modified: formatDate() },
    select: { submission_version_id: true },
  });
  if (!claimed) {
    return { ok: false, result: { ok: false, reason: 'stale' } };
  }
  return { ok: true, submissionVersionId: claimed.submission_version_id };
}

async function latestSubmitted(tx: Prisma.TransactionClient, aRef: string): Promise<Target> {
  const versions = await submittedVersions(aRef, tx);
  const latest = versions[versions.length - 1];
  if (!latest) {
    return { ok: false, result: { ok: false, reason: 'wrong-state' } };
  }
  return { ok: true, submissionVersionId: latest.id };
}

type Move = { workflow: Workflow; name: string; context?: TransitionContext };

async function move(tx: Prisma.TransactionClient, aRef: string, { workflow, name, context }: Move) {
  let target: Target;
  if (context?.order) {
    target = await claimSeq(tx, aRef, context.order);
  } else {
    target = await latestSubmitted(tx, aRef);
  }
  if (!target.ok) {
    return target.result;
  }
  const result = await applyPeerStatus(target.submissionVersionId, {
    workflow,
    transitionName: name,
    context,
    tx,
  });
  if (!result.ok) {
    throw new RefusedTransition(result);
  }
  return result;
}

export function createDbSenderWorkflow(workflow: Workflow): WorkflowPort {
  return {
    start: () => Promise.resolve(workflow.initialState),
    async state(aRef) {
      const versions = await submittedVersions(aRef);
      return versions[versions.length - 1]?.status ?? null;
    },
    async transition(aRef, name, context) {
      const prisma = await getPrismaClient();
      try {
        const result = await prisma.$transaction((tx) =>
          move(tx, aRef, { workflow, name, context }),
        );
        return result;
      } catch (error) {
        if (error instanceof RefusedTransition) {
          return error.result;
        }
        throw error;
      }
    },
  };
}
