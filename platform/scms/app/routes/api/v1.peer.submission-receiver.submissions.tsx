import { error405, KnownJobTypes } from '@curvenote/scms-core';
import type { SubmitAccepted } from '@curvenote/scms-peer';
import { answerReceiverRequest, enqueueAndDispatchJob, getConfig } from '@curvenote/scms-server';
import { uuidv7 } from 'uuidv7';
import type { Route } from './+types/v1.peer.submission-receiver.submissions';

export function loader() {
  throw error405();
}

export async function action({ request }: Route.ActionArgs) {
  const response = await answerReceiverRequest(request);
  if (response.status !== 202) {
    return response;
  }
  const accepted: SubmitAccepted = await response.clone().json();
  const config = await getConfig();
  await enqueueAndDispatchJob({
    job_id: uuidv7(),
    job_type: KnownJobTypes.PEER_FETCH_FILES,
    payload: { b_id: accepted.bId },
    invoked_by_id: config.api.submissionsServiceAccount.id,
  });
  return response;
}
