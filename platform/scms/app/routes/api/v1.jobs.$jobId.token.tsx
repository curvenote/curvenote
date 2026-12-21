import type { Route } from './+types/v1.jobs.$jobId.token';
import {
  isSafeRouteParam,
  registerExtensionJobs,
  renewJobTokenForRequest,
} from '@curvenote/scms-server';
import { error404, error405, httpError } from '@curvenote/scms-core';
import { extensions } from '../../extensions/server';

/**
 * POST /v1/jobs/:jobId/token: a worker renews its job token while its job is queued or
 * running. The bearer must be a job token for this job; the rules are `renewJobTokenForRequest`'s.
 */
export function loader() {
  throw error405();
}

export async function action(args: Route.ActionArgs) {
  if (args.request.method !== 'POST') throw error405();
  const { jobId } = args.params;
  if (!jobId) throw httpError(400, 'Missing jobId');
  // This action runs no context helper, so withContext's route-param check does not cover it
  if (!isSafeRouteParam(jobId)) throw error404();
  return renewJobTokenForRequest(args.request, jobId, registerExtensionJobs(extensions));
}
