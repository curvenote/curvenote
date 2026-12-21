import type { Route } from './+types/v1.jobs.$jobId.token.exchange';
import {
  getConfig,
  handleTokenExchange,
  isSafeRouteParam,
  registerExtensionJobs,
} from '@curvenote/scms-server';
import { error404, error405, httpError } from '@curvenote/scms-core';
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
  // This action runs no context helper, so withContext's route-param check does not cover it
  if (!isSafeRouteParam(jobId)) throw error404();
  return handleTokenExchange(args.request, jobId, {
    config: await getConfig(),
    extensionJobs: registerExtensionJobs(extensions),
  });
}
