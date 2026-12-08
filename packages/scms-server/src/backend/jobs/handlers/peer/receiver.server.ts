import type { Receiver } from '@curvenote/submission-receiver';
import type { Context } from '../../../context.server.js';
import { createScmsReceiver } from '../../../peer/receiver/receiver.server.js';
import { loadReceivingSite } from '../../../peer/receiver/site.server.js';

export const NO_RECEIVER = "This SCMS doesn't receive peer submissions";

export async function jobReceiver(ctx: Context, actorId?: string): Promise<Receiver | null> {
  const site = await loadReceivingSite(ctx);
  if (!site) {
    return null;
  }
  return createScmsReceiver(ctx, site, actorId);
}
