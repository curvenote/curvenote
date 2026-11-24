/**
 * The test process's network, as a worker sees it: every `fetch` made in this process is recorded
 * (method, URL, status and the bearer it carried), so a flow can see which calls a worker made and
 * with which token, and the GCP metadata server a Cloud Run worker asks for its identity token is
 * stood in for: it answers with a Google-shaped identity token signed by the test identity issuer
 * the test server trusts (`api.platformIdentity.testJwks`), for the audience asked for.
 *
 * Installed once, before the worker is built (`gcpMetadataIdentityTokenSource` keeps the `fetch`
 * it is created with). Nothing here logs a token.
 */
import { identity } from '@curvenote/scms-server/testing';

export type RecordedRequest = {
  method: string;
  url: string;
  status: number | 'error';
  bearer?: string;
};

const METADATA_HOST = 'metadata.google.internal';
const METADATA_IDENTITY_PATH = '/computeMetadata/v1/instance/service-accounts/default/identity';

const state = {
  installed: false,
  requests: [] as RecordedRequest[],
  /** When false the metadata server is down (a worker that cannot get its identity). */
  metadataUp: true,
  /** Claims the metadata server's identity token gets, replacing the test worker's. */
  identityClaims: {} as Record<string, unknown>,
};

function bearerOf(init?: RequestInit): string | undefined {
  const headers = new Headers(init?.headers);
  const value = headers.get('authorization');
  return value?.replace(/^Bearer\s+/i, '') || undefined;
}

export function installNetwork(): void {
  if (state.installed) return;
  state.installed = true;
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();
    if (new URL(url).hostname === METADATA_HOST) {
      if (!state.metadataUp) throw new TypeError('fetch failed (metadata server down)');
      // Answer as the real metadata server does: 404 on any other path, 403 without the header
      if (new URL(url).pathname !== METADATA_IDENTITY_PATH) {
        return new Response('Not Found', { status: 404 });
      }
      if (new Headers(init?.headers).get('metadata-flavor') !== 'Google') {
        return new Response('Missing Metadata-Flavor:Google header', { status: 403 });
      }
      const audience = new URL(url).searchParams.get('audience') ?? '';
      const token = await identity.token({ aud: audience, ...state.identityClaims });
      return new Response(token, { status: 200 });
    }
    const entry: RecordedRequest = { method, url, status: 'error', bearer: bearerOf(init) };
    state.requests.push(entry);
    const response = await original(input, init);
    entry.status = response.status;
    return response;
  }) as typeof fetch;
}

/** Requests made since `from` (an index from `requestMark`). */
export function requestsSince(from = 0): RecordedRequest[] {
  return state.requests.slice(from);
}

export function requestMark(): number {
  return state.requests.length;
}

export function setMetadataServer(opts: { up?: boolean; claims?: Record<string, unknown> }) {
  if (opts.up !== undefined) state.metadataUp = opts.up;
  if (opts.claims !== undefined) state.identityClaims = opts.claims;
}
