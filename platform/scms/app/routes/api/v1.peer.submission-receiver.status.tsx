import { error405 } from '@curvenote/scms-core';
import { answerReceiverRequest } from '@curvenote/scms-server';
import type { Route } from './+types/v1.peer.submission-receiver.status';

export function loader() {
  throw error405();
}

export async function action({ request }: Route.ActionArgs) {
  return answerReceiverRequest(request);
}
