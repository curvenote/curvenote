import type { LoaderFunctionArgs } from 'react-router';
import { data } from 'react-router';
import { withAppWorkContext } from '@curvenote/scms-server';
import {
  getWorkflows,
  registerExtensionWorkflows,
  scopes,
  trimWorkVersionTimeline,
  workVersionsSeeAllUrl,
} from '@curvenote/scms-core';
import { extensions } from '../../../extensions/client.js';
import { extensions as serverExtensions } from '../../../extensions/server.js';
import { checkServicesForUser } from '../works.$workId/checkServiceVisibility.server.js';
import { dbLoadWorkVersionsTimeline } from './db.server.js';

/**
 * Resource route powering the works-listing work-version timeline hover card.
 *
 * JSON-only, no default export. Contract:
 *   GET /app/works/:workId/versions
 *     200 -> TrimmedVersionTimeline<WorkVersionTimelineEntry>   (newest first, max 8 visible)
 */
export async function loader(args: LoaderFunctionArgs) {
  const ctx = await withAppWorkContext(args, [scopes.work.id.read], { redirect: false });

  const workflows = getWorkflows(ctx.$config, registerExtensionWorkflows(extensions));
  const { hiddenIds } = checkServicesForUser(ctx.$config, ctx.user, serverExtensions);
  const versions = await dbLoadWorkVersionsTimeline(ctx.work.id, workflows, {
    excludeCheckKinds: hiddenIds,
  });
  return data(trimWorkVersionTimeline(versions, workVersionsSeeAllUrl(ctx.work.id)));
}
