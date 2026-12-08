import type { TransitionContext, TransitionResult } from '@curvenote/scms-peer';
import type { Workflow } from '@curvenote/scms-core';
import { ActivityType, Prisma } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import { getConfig } from '../../app-config.server.js';
import { getPrismaClient } from '../prisma.server.js';

export type PeerStatusChange = {
  workflow: Workflow;
  transitionName: string;
  context?: TransitionContext;
  actorId?: string;
  tx?: Prisma.TransactionClient;
};

async function writeStatus(
  tx: Prisma.TransactionClient,
  submissionVersionId: string,
  change: PeerStatusChange,
): Promise<TransitionResult> {
  const transition = change.workflow.transitions.find((t) => t.name === change.transitionName);
  if (!transition) {
    return { ok: false, reason: 'unknown-transition' };
  }
  const timestamp = new Date().toISOString();
  const [updated] = await tx.submissionVersion.updateManyAndReturn({
    where: {
      id: submissionVersionId,
      ...(transition.sourceStateName === null ? {} : { status: transition.sourceStateName }),
    },
    data: {
      status: transition.targetStateName,
      transition: Prisma.JsonNull,
      date_modified: timestamp,
    },
    select: { id: true, submission_id: true },
  });
  if (!updated) {
    return { ok: false, reason: 'wrong-state' };
  }
  const note = change.context?.note;
  const config = await getConfig();
  await tx.activity.create({
    data: {
      id: uuidv7(),
      date_created: timestamp,
      date_modified: timestamp,
      activity_by_id: change.actorId ?? config.api.submissionsServiceAccount.id,
      activity_type: ActivityType.SUBMISSION_VERSION_STATUS_CHANGE,
      submission_id: updated.submission_id,
      submission_version_id: updated.id,
      status: transition.targetStateName,
      transition,
      ...(note ? { data: { note } } : {}),
    },
    select: { id: true },
  });
  const doi = change.context?.data.doi;
  if (typeof doi === 'string') {
    await tx.submission.update({
      where: { id: updated.submission_id },
      data: { doi, date_modified: timestamp },
      select: { id: true },
    });
  }
  return { ok: true, state: transition.targetStateName };
}

export async function applyPeerStatus(
  submissionVersionId: string,
  change: PeerStatusChange,
): Promise<TransitionResult> {
  if (change.tx) {
    return writeStatus(change.tx, submissionVersionId, change);
  }
  const prisma = await getPrismaClient();
  return prisma.$transaction((tx) => writeStatus(tx, submissionVersionId, change));
}
