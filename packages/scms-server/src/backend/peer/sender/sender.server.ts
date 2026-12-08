import type { PeerSenderSite, Workflow } from '@curvenote/scms-core';
import { createSender, type Sender } from '@curvenote/submission-sender';
import type { Context } from '../../context.server.js';
import { getPeerContext } from '../context.server.js';
import { receiverOriginFor } from './receiverOrigin.server.js';
import { createDbSenderStore } from './store.server.js';
import { createDbSenderWorkflow } from './workflow.server.js';

export function createScmsSender(
  ctx: Context,
  site: PeerSenderSite,
  workflow: Workflow,
): Sender | null {
  const context = getPeerContext(ctx.$config);
  const receiverOrigin = receiverOriginFor(ctx.$config, site);
  if (!context || !receiverOrigin) {
    return null;
  }
  return createSender({
    context,
    receiverOrigin,
    store: createDbSenderStore(receiverOrigin),
    workflow: createDbSenderWorkflow(workflow),
    actions: site.messageActions,
  });
}
