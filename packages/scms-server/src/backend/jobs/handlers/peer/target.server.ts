import {
  resolvePeerSender,
  type PeerSenderSite,
  type PeerSitesExtension,
  type Workflow,
} from '@curvenote/scms-core';
import { formatDate } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import type { Context } from '../../../context.server.js';
import { SiteContext } from '../../../context.site.server.js';
import { dbGetSite } from '../../../loaders/sites/get.server.js';
import { applyPeerStatus } from '../../../peer/status.server.js';
import { getPrismaClient } from '../../../prisma.server.js';
import { getAppExtensions } from '../../../../extensions/registry.server.js';
import { dbGetWorkflowForSubmission } from '../../../../workflow/utils.server.js';

export type SendTarget = {
  submissionVersionId: string;
  site: PeerSenderSite;
  workflow: Workflow;
  status: string;
};

type NotSent = { note: string; tx?: Prisma.TransactionClient };

export async function versionSiteContext(ctx: Context, submissionVersionId: string) {
  const prisma = await getPrismaClient();
  const version = await prisma.submissionVersion.findUniqueOrThrow({
    where: { id: submissionVersionId },
    select: { submission: { select: { site: { select: { name: true } } } } },
  });
  const site = await dbGetSite(version.submission.site.name);
  if (!site) {
    throw new Error(`Site ${version.submission.site.name} is missing`);
  }
  return new SiteContext(ctx, site);
}

export async function sendTarget(
  ctx: SiteContext,
  extensions: PeerSitesExtension[],
  submissionVersionId: string,
): Promise<SendTarget | null> {
  const site = resolvePeerSender(ctx.$config, extensions, ctx.site.name);
  if (!site) {
    return null;
  }
  const prisma = await getPrismaClient();
  const version = await prisma.submissionVersion.findUniqueOrThrow({
    where: { id: submissionVersionId },
    select: { status: true, submission_id: true },
  });
  const workflow = await dbGetWorkflowForSubmission(ctx, version.submission_id, extensions);
  return { submissionVersionId, site, workflow, status: version.status };
}

export async function markNotSent(target: SendTarget, { note, tx }: NotSent): Promise<void> {
  const { submissionVersionId, site, workflow } = target;
  const result = await applyPeerStatus(submissionVersionId, {
    workflow,
    transitionName: site.notSentTransition,
    context: { note, data: {} },
    tx,
  });
  if (!result.ok) {
    throw new Error(
      `${site.notSentTransition} could not move submission version ${submissionVersionId}: ${result.reason}`,
    );
  }
}

export async function closeAsNotSent(
  target: SendTarget,
  note: string,
  attempts?: number,
): Promise<boolean> {
  const { submissionVersionId, workflow } = target;
  const prisma = await getPrismaClient();
  return prisma.$transaction(async (tx) => {
    const version = await tx.submissionVersion.findUniqueOrThrow({
      where: { id: submissionVersionId },
      select: { status: true },
    });
    if (version.status !== workflow.initialState) {
      return false;
    }
    const row = await tx.peerSentVersion.findUnique({
      where: { submission_version_id: submissionVersionId },
      select: { id: true },
    });
    if (row) {
      const closed = await tx.peerSentVersion.updateMany({
        where: { id: row.id, state: 'sending' },
        data: { state: 'not_sent', attempts, date_modified: formatDate() },
      });
      if (closed.count === 0) {
        return false;
      }
    }
    await markNotSent(target, { note, tx });
    return true;
  });
}

export async function markNotSentAfterJobFailure(
  ctx: Context,
  submissionVersionId: string,
): Promise<void> {
  const siteCtx = await versionSiteContext(ctx, submissionVersionId);
  const target = await sendTarget(siteCtx, getAppExtensions(), submissionVersionId);
  if (target) {
    await closeAsNotSent(target, "Couldn't send");
  }
}
