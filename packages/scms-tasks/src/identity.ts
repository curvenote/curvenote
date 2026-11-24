/**
 * Platform identity for workers: a Cloud Run worker proves who it is with a Google
 * identity token from its metadata server and exchanges it at the SCMS for its job token, so a job
 * can be dispatched with no bearer in its Pub/Sub attributes.
 *
 * The audience is the SCMS v1 base derived from the message's `jobUrl` (`getWorksApiBase`), and the
 * exchange URL is `${jobUrl}/token/exchange`: no attribute can redirect either. An identity token
 * sent to the wrong host is minted for that host's audience, so the SCMS refuses it. Nothing here
 * logs or puts a token in an error message.
 */
import { dockerAwareFetch } from './dockerFetch.js';
import { getWorksApiBase } from './works.js';

/** Returns a Google-signed identity token for the audience. */
export type IdentityTokenSource = (audience: string) => Promise<string>;

/** The metadata server could not give an identity token (retryable). */
export class IdentityUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdentityUnavailable';
  }
}

/** The SCMS refused the exchange (401, 403 or 404): not this worker's job to run, or off. */
export class TokenExchangeRefused extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`token exchange refused (${status})`);
    this.name = 'TokenExchangeRefused';
    this.status = status;
  }
}

/**
 * The message's `jobUrl` cannot be exchanged at (not an http(s) URL ending
 * `/jobs/<id>`, or with a query or fragment). Permanent: redelivering the message cannot fix it.
 */
export class InvalidJobUrl extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidJobUrl';
  }
}

const METADATA_HOST = 'metadata.google.internal';
const METADATA_TIMEOUT_MS = 3000;
const EXCHANGE_TIMEOUT_MS = 10_000;
const REFUSED = new Set([401, 403, 404]);

function looksLikeJwt(value: string): boolean {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(value);
}

/**
 * GET http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity
 * ?audience=<aud>&format=full with `Metadata-Flavor: Google`, 3 s timeout. `format=full` puts the
 * service account's `email` and `email_verified` in the token, which the SCMS requires. Throws
 * `IdentityUnavailable` on a network error, a non-200 or a body that is not a token.
 */
export function gcpMetadataIdentityTokenSource(
  opts: { fetch?: typeof fetch; host?: string } = {},
): IdentityTokenSource {
  const fetcher = opts.fetch ?? fetch;
  const host = opts.host ?? METADATA_HOST;
  return async (audience: string) => {
    const url = new URL(
      `http://${host}/computeMetadata/v1/instance/service-accounts/default/identity`,
    );
    url.searchParams.set('audience', audience);
    url.searchParams.set('format', 'full');
    let response: Response;
    try {
      response = await fetcher(url.toString(), {
        headers: { 'Metadata-Flavor': 'Google' },
        signal: AbortSignal.timeout(METADATA_TIMEOUT_MS),
      });
    } catch (error) {
      throw new IdentityUnavailable(
        `metadata server unreachable (${error instanceof Error ? error.name : 'error'})`,
      );
    }
    if (response.status !== 200) {
      throw new IdentityUnavailable(`metadata server answered ${response.status}`);
    }
    const token = (await response.text()).trim();
    if (!looksLikeJwt(token)) throw new IdentityUnavailable('metadata server gave no token');
    return token;
  };
}

/**
 * The exchange URL for a job URL: `${jobUrl}/token/exchange`. Throws `InvalidJobUrl` (before any
 * call) for a job URL that is not an http(s) URL ending `/jobs/<id>`, or that has a query or
 * fragment.
 */
function exchangeUrlFor(jobUrl: string): string {
  let url: URL;
  try {
    url = new URL(jobUrl);
  } catch {
    throw new InvalidJobUrl('jobUrl is not a URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new InvalidJobUrl('jobUrl must be an http(s) URL');
  }
  if (url.search || url.hash || jobUrl.includes('#') || jobUrl.includes('?')) {
    throw new InvalidJobUrl('jobUrl must not carry a query or fragment');
  }
  const path = url.pathname.replace(/\/$/, '');
  if (!/\/jobs\/[^/]+$/.test(path)) throw new InvalidJobUrl('jobUrl must end in /jobs/<id>');
  return `${url.origin}${path}/token/exchange`;
}

/**
 * POST `${jobUrl}/token/exchange` with `Authorization: Bearer <identity token>` and body
 * `{ nonce }` (the nonce the SCMS published with the dispatch, `tokenExchangeNonce`; `{}`
 * without one, which the SCMS refuses); the identity token's audience is
 * `getWorksApiBase({ jobUrl })`. 401, 403 and 404 throw
 * `TokenExchangeRefused`; 5xx, 429, any other answer, a 200 without an access token and network
 * errors throw a plain Error (retryable). `IdentityUnavailable` from the source passes through.
 */
export async function exchangeForJobToken(
  jobUrl: string,
  identity: IdentityTokenSource,
  opts: { fetch?: typeof fetch; nonce?: string } = {},
): Promise<{ token: string; expiresIn: number }> {
  const exchangeUrl = exchangeUrlFor(jobUrl);
  const audience = getWorksApiBase({ jobUrl });
  if (!audience) throw new InvalidJobUrl('jobUrl has no SCMS base');
  const identityToken = await identity(audience);
  const fetcher = opts.fetch ?? dockerAwareFetch;
  let response: Response;
  try {
    response = await fetcher(exchangeUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${identityToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(opts.nonce ? { nonce: opts.nonce } : {}),
      signal: AbortSignal.timeout(EXCHANGE_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(`token exchange failed (${error instanceof Error ? error.name : 'error'})`);
  }
  if (REFUSED.has(response.status)) throw new TokenExchangeRefused(response.status);
  if (response.status !== 200) throw new Error(`token exchange failed (${response.status})`);
  let body: { access_token?: unknown; expires_in?: unknown };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new Error('token exchange failed (bad-response)');
  }
  if (typeof body?.access_token !== 'string' || !looksLikeJwt(body.access_token)) {
    throw new Error('token exchange failed (bad-response)');
  }
  return {
    token: body.access_token,
    expiresIn: typeof body.expires_in === 'number' ? body.expires_in : 0,
  };
}
