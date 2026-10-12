import type { LoaderFunctionArgs } from 'react-router';
import { getPrismaClient } from '@curvenote/scms-server';
import {
  bringPollForward,
  type CallbackOutcome,
} from '../../backend/jobs/crossrefCallback.server.js';

const STATUS: Record<CallbackOutcome, 200 | 503> = {
  missing_id: 200,
  unknown_id: 200,
  settled: 200,
  poll_brought_forward: 200,
  no_scheduled_poll: 503,
};

/**
 * Crossref's notification callback, unauthenticated: Crossref does not sign its callbacks.
 * Crossref retries any answer other than 200 or 500 every 7 to 10 minutes for seven days, and a 500
 * stops it for good, so every failure answers 503 instead of letting React Router answer 500.
 * Crossref's documentation does not fix the method, so GET and POST are handled alike.
 */
export async function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  const externalId = request.headers.get('CROSSREF-EXTERNAL-ID');
  const loggedId = JSON.stringify(externalId);
  try {
    const prisma = await getPrismaClient();
    const outcome = await bringPollForward(prisma, externalId);
    console.log('[crossref-callback]', loggedId, outcome);
    return new Response(null, { status: STATUS[outcome] });
  } catch (error) {
    console.error('[crossref-callback]', loggedId, 'failed, asking Crossref to retry', error);
    return new Response(null, { status: 503 });
  }
}

export const action = loader;
