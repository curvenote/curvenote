import type { Route } from './+types/well-known.jwks';
import { getConfig, jwksResponse } from '@curvenote/scms-server';

/**
 * GET /.well-known/jwks.json: the public keys that verify job and cron tokens, for
 * verifiers outside the SCMS. Public by design (public keys only, never the private key or the
 * queue stamp secret); 404 unless `api.machineTokens.publishJwks` is set. The rules are
 * `jwksResponse`'s.
 */
export async function loader(args: Route.LoaderArgs) {
  return jwksResponse(args.request, await getConfig());
}
