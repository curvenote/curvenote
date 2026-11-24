import type { Route } from './+types/v1.jobs.$jobId.token';
import { registerExtensionJobs, renewJobTokenForRequest } from '@curvenote/scms-server';
import { error405, httpError } from '@curvenote/scms-core';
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
  return renewJobTokenForRequest(args.request, jobId, registerExtensionJobs(extensions));
}
