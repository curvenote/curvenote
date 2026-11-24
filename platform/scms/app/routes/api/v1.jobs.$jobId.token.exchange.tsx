import type { Route } from './+types/v1.jobs.$jobId.token.exchange';
import { getConfig, handleTokenExchange, registerExtensionJobs } from '@curvenote/scms-server';
import { error405, httpError } from '@curvenote/scms-core';
import { extensions } from '../../extensions/server';

/**
 * POST /v1/jobs/:jobId/token/exchange: a Cloud Run worker exchanges its Google
 * identity token for the job token its job was dispatched with. Off (404) unless
 * `api.platformIdentity` lists audiences and workers; the rules are `handleTokenExchange`'s. Never
 * `withContext`: a Google token is not an SCMS credential.
 */
export function loader() {
  throw error405();
}

export async function action(args: Route.ActionArgs) {
  const { jobId } = args.params;
  if (!jobId) throw httpError(400, 'Missing jobId');
  return handleTokenExchange(args.request, jobId, {
    config: await getConfig(),
    extensionJobs: registerExtensionJobs(extensions),
  });
}
