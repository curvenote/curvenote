import type { Route } from './+types/well-known.jwks';
import { getConfig, jwksResponse } from '@curvenote/scms-server';

/**
 * GET /.well-known/jwks.json: the public keys that verify job and cron tokens, for
 * verifiers outside the SCMS, and the keys peers verify this SCMS with. Public by design (public
 * keys only, never a private key or the queue stamp secret). The rules are
 * `jwksResponse`'s.
 */
export async function loader(args: Route.LoaderArgs) {
  return jwksResponse(args.request, await getConfig());
}
