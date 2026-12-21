import type { ActionFunctionArgs } from 'react-router';
import { site as siteScopes } from '@curvenote/scms-core';
import { withAppSiteContext } from '@curvenote/scms-server';
import { actionServiceAccount } from '../../backend/serviceAccount/actions.server.js';

/**
 * The site's service account: making and removing it, and its tokens. The Service accounts tab
 * on Users & Access posts here. It needs only the `site.serviceAccount.*` scopes, never the users
 * scopes: anyone who can see the account gets this far, and each form action then checks its own
 * scope.
 */
export async function action(args: ActionFunctionArgs) {
  const ctx = await withAppSiteContext(args, [siteScopes.serviceAccount.list], {
    redirect: false,
  });
  return actionServiceAccount(ctx, await args.request.formData());
}
