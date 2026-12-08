import { error405 } from '@curvenote/scms-core';
import { answerPing, isPeerIntegration } from '@curvenote/scms-peer';
import { getConfig, getPeerContext } from '@curvenote/scms-server';
import type { Route } from './+types/v1.peer.$integration.ping';

export function loader() {
  throw error405();
}

export async function action({ request, params }: Route.ActionArgs) {
  const { integration } = params;
  if (!isPeerIntegration(integration)) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }
  const config = await getConfig();
  return answerPing(request, getPeerContext(config), integration);
}
