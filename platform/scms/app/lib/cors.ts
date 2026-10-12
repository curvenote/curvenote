/**
 * CORS for a public site's published content: any origin may read it, as an anonymous visitor.
 * `*` without credentials means the browser never sends the session cookie, and `Authorization`
 * isn't allowed, so a cross-origin call sees only what anyone could. Private sites get no CORS
 * headers.
 */
const PUBLIC_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
};

type Site = { private: boolean };

function withCors(site: Site, response: Response) {
  if (site.private) return response;
  for (const [name, value] of Object.entries(PUBLIC_CORS_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
}

/**
 * Runs a read of `site` with CORS: answers the preflight (React Router sends `OPTIONS` to the
 * loader), and adds the headers to the response `read` returns or throws.
 */
export async function publicSiteCors(
  site: Site,
  request: Request,
  read: () => Promise<Response>,
): Promise<Response> {
  if (request.method === 'OPTIONS') return withCors(site, new Response(null, { status: 204 }));
  try {
    return withCors(site, await read());
  } catch (error) {
    if (error instanceof Response) throw withCors(site, error);
    throw error;
  }
}
