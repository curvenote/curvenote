import { resolvePeerReceiver } from '@curvenote/scms-core';
import type { Context } from '../../context.server.js';
import { SiteContext } from '../../context.site.server.js';
import { dbGetSite } from '../../loaders/sites/get.server.js';
import { getAppExtensions } from '../../../extensions/registry.server.js';
import { dbGetWorkflowForCollection } from '../../../workflow/utils.server.js';
import type { ReceivingSite } from './records.server.js';

export async function loadReceivingSite(ctx: Context): Promise<ReceivingSite | null> {
  const extensions = getAppExtensions();
  const declared = resolvePeerReceiver(ctx.$config, extensions);
  if (!declared) {
    return null;
  }
  const site = await dbGetSite(declared.siteName);
  if (!site) {
    return null;
  }
  const collection = site.collections.find(({ default: isDefault }) => isDefault);
  if (!collection) {
    throw new Error(`Receiving site ${declared.siteName} has no default collection`);
  }
  const siteCtx = new SiteContext(ctx, site);
  const workflow = await dbGetWorkflowForCollection(siteCtx, collection.id, extensions);
  return { name: site.name, workflow };
}
