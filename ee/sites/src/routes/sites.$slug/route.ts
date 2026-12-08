import type { LoaderFunctionArgs } from 'react-router';
import { redirect } from 'react-router';
import { getSitesRoute } from '../../backend/sitesRouter/db.server.js';
import { sitesRouterTarget } from '../../backend/sitesRouter/redirect.js';

function notFound() {
  return new Response('Not Found', { status: 404 });
}

/**
 * Public and unauthenticated: `/sites/<slug>/<path>?<query>` answers 302 to
 * `https://<domain>/<path>?<query>`, where a platform admin set `<domain>` for `<slug>` in the
 * Sites extension's admin card. An unknown slug answers 404.
 */
export async function loader({ request, params }: LoaderFunctionArgs): Promise<Response> {
  const slug = (params.slug ?? '').toLowerCase();
  const route = await getSitesRoute(slug);
  if (!route) return notFound();

  // The raw path after `/sites/<slug>`, still percent-encoded (params['*'] is decoded).
  const url = new URL(request.url);
  const rest = url.pathname.split('/').slice(3).join('/');
  const target = sitesRouterTarget(route.domain, rest, url.search);
  if (!target) return notFound();
  return redirect(target, 302);
}
