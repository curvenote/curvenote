import { httpError } from '@curvenote/scms-core';

/**
 * Landing target for the vercel.json rewrite that rejects paths containing a
 * `.`/`..` segment (raw or percent-encoded) at the edge. A raw request-target
 * like `/v1/doi/%2e%2e/%2e%2e` collapses to `/` inside `new Request()`, so no
 * code in the app's request pipeline can tell the request ever left the `/v1`
 * namespace — the edge rewrite is what keeps it out of the app-shell render.
 */
export async function loader() {
  throw httpError(400, 'Paths containing "." or ".." segments are not allowed.');
}

export async function action() {
  throw httpError(400, 'Paths containing "." or ".." segments are not allowed.');
}
