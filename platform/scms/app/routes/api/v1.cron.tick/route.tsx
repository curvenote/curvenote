import {
  getConfig,
  getCronEndpoints,
  registerExtensionJobs,
  runDueCronJobs,
  verifyBearerSecret,
} from '@curvenote/scms-server';
import { waitUntil } from '@vercel/functions';
import { extensions } from '../../../extensions/server';
import type { Route } from './+types/route';

export const config = {
  maxDuration: 300,
};

export function loader() {
  return Response.json({ error: 'Method Not Allowed' }, { status: 405 });
}

/**
 * POST /v1/cron/tick — master cron tick (Postgres pg_cron → app).
 * Verifies Bearer api.cron.secret, then runs due CronJob rows in the background.
 */
export async function action(args: Route.ActionArgs) {
  const appConfig = await getConfig();
  const secret = appConfig.api.cron?.secret ?? '';
  const authHeader = args.request.headers.get('Authorization');

  if (!secret) {
    console.error('[cron/tick] refused: api.cron.secret is not set, so no scheduled job runs');
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!verifyBearerSecret(authHeader, secret)) {
    console.error(
      '[cron/tick] refused: the Bearer secret does not match api.cron.secret. If pg_cron sent it, use "Push secret from app-config" on System › Cron',
    );
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  waitUntil(
    runDueCronJobs(undefined, {
      cronEndpoints: getCronEndpoints(extensions),
      extensionJobs: registerExtensionJobs(extensions),
    }).catch((error) => {
      console.error('[cron/tick] runDueCronJobs failed', error);
    }),
  );

  return Response.json({ status: 'accepted' }, { status: 202 });
}
