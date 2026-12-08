import { createReceiver, type Receiver } from '@curvenote/submission-receiver';
import type { Context } from '../../context.server.js';
import { getPeerContext } from '../context.server.js';
import { createFileTransport } from './fileTransport.server.js';
import { saveReceivedFile } from './files.server.js';
import { transitionMessagesFrom } from './messages.js';
import type { ReceivingSite } from './records.server.js';
import { createDbReceiverStore } from './store.server.js';
import { receiverTransaction } from './transaction.server.js';
import { createDbReceiverWorkflow } from './workflow.server.js';

export function createScmsReceiver(
  ctx: Context,
  site: ReceivingSite,
  actorId?: string,
): Receiver | null {
  const context = getPeerContext(ctx.$config);
  if (!context) {
    return null;
  }
  return createReceiver({
    context,
    store: createDbReceiverStore(site),
    workflow: createDbReceiverWorkflow(site.workflow, actorId),
    messages: transitionMessagesFrom(site.workflow),
    saveFile: (saving, response) => saveReceivedFile(ctx, { ...saving, response }),
    fileTransport: createFileTransport(),
    transaction: receiverTransaction({ site, actorId }),
  });
}
