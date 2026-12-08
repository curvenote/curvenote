import { resolvePeerSender, type PeerSenderSite, type Workflow } from '@curvenote/scms-core';
import type { Context } from '../../context.server.js';
import { SiteContext } from '../../context.site.server.js';
import { dbGetSite } from '../../loaders/sites/get.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { getAppExtensions } from '../../../extensions/registry.server.js';
import { dbGetWorkflowForSubmission } from '../../../workflow/utils.server.js';

export type SendingSite = { site: PeerSenderSite; workflow: Workflow };

export async function loadSendingSite(ctx: Context, aRef: string): Promise<SendingSite | null> {
  const prisma = await getPrismaClient();
  const submission = await prisma.submission.findUnique({
    where: { id: aRef },
    select: { site: { select: { name: true } } },
  });
  if (!submission) {
    return null;
  }
  const extensions = getAppExtensions();
  const site = resolvePeerSender(ctx.$config, extensions, submission.site.name);
  if (!site) {
    return null;
  }
  const record = await dbGetSite(site.siteName);
  if (!record) {
    throw new Error(`Site ${site.siteName} is missing`);
  }
  const workflow = await dbGetWorkflowForSubmission(new SiteContext(ctx, record), aRef, extensions);
  return { site, workflow };
}
