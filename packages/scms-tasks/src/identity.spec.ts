// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  IdentityUnavailable,
  InvalidJobUrl,
  TokenExchangeRefused,
  exchangeForJobToken,
  gcpMetadataIdentityTokenSource,
} from './identity';

/**
 * A Cloud Run worker gets a Google identity token for the SCMS from its metadata server
 * and exchanges it at `${jobUrl}/token/exchange` for its job token. The audience is the SCMS v1
 * base the worker derives from its job URL (`getWorksApiBase`); the exchange URL is the job URL's,
 * never a message attribute. 401, 403 and 404 are a refusal (the job is not the worker's to run);
 * 5xx, 429 and network errors are retryable. Nothing logs a token.
 */

const JOB_URL = 'https://scms.test/v1/jobs/job-1';
const ID_TOKEN = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig-identity';
const JOB_TOKEN = 'eyJ0eXAiOiJzY21zLWpvYitqd3QifQ.eyJleHAiOjF9.sig-job';

type Call = { url: string; init: RequestInit | undefined };

function fakeFetch(respond: (url: string) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    calls.push({ url, init });
    return respond(url);
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

let logged: unknown[][];
beforeEach(() => {
  logged = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logged.push(args);
    });
  }
});
afterEach(() => vi.restoreAllMocks());

describe('gcpMetadataIdentityTokenSource', () => {
  it('metadata source calls the identity URL with audience, format=full and Metadata-Flavor: Google', async () => {
    const { fetch, calls } = fakeFetch(() => new Response(`${ID_TOKEN}\n`, { status: 200 }));
    const source = gcpMetadataIdentityTokenSource({ fetch });
    expect(await source('https://scms.test/v1')).toBe(ID_TOKEN);
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0].url);
    expect(`${url.origin}${url.pathname}`).toBe(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity',
    );
    expect(url.searchParams.get('audience')).toBe('https://scms.test/v1');
    expect(url.searchParams.get('format')).toBe('full');
    expect(new Headers(calls[0].init?.headers).get('Metadata-Flavor')).toBe('Google');
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('a host option replaces the metadata host (an emulator)', async () => {
    const { fetch, calls } = fakeFetch(() => new Response(ID_TOKEN, { status: 200 }));
    await gcpMetadataIdentityTokenSource({ fetch, host: 'localhost:8999' })('aud');
    expect(new URL(calls[0].url).origin).toBe('http://localhost:8999');
  });

  it('metadata source throws IdentityUnavailable on a network error or non-200', async () => {
    const down = fakeFetch(() => {
      throw new TypeError('fetch failed');
    });
    await expect(
      gcpMetadataIdentityTokenSource({ fetch: down.fetch })('aud'),
    ).rejects.toBeInstanceOf(IdentityUnavailable);
    const missing = fakeFetch(() => new Response('not found', { status: 404 }));
    await expect(
      gcpMetadataIdentityTokenSource({ fetch: missing.fetch })('aud'),
    ).rejects.toBeInstanceOf(IdentityUnavailable);
    const garbage = fakeFetch(() => new Response('<html>', { status: 200 }));
    await expect(
      gcpMetadataIdentityTokenSource({ fetch: garbage.fetch })('aud'),
    ).rejects.toBeInstanceOf(IdentityUnavailable);
  });
});

describe('exchangeForJobToken', () => {
  const identity = vi.fn<(audience: string) => Promise<string>>(async () => ID_TOKEN);

  beforeEach(() => identity.mockClear());

  function exchangeResponse(
    status = 200,
    body: unknown = { access_token: JOB_TOKEN, expires_in: 3600 },
  ) {
    return () => new Response(JSON.stringify(body), { status });
  }

  it('exchange posts to ${jobUrl}/token/exchange with the identity token as bearer and audience from getWorksApiBase', async () => {
    const { fetch, calls } = fakeFetch(exchangeResponse());
    await exchangeForJobToken(JOB_URL, identity, { fetch });
    expect(identity).toHaveBeenCalledWith('https://scms.test/v1');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://scms.test/v1/jobs/job-1/token/exchange');
    expect(calls[0].init?.method).toBe('POST');
    expect(new Headers(calls[0].init?.headers).get('Authorization')).toBe(`Bearer ${ID_TOKEN}`);
    expect(calls[0].init?.body).toBe('{}');
  });

  it('the dispatch nonce is sent in the body as {"nonce": …}', async () => {
    const { fetch, calls } = fakeFetch(exchangeResponse());
    await exchangeForJobToken(JOB_URL, identity, { fetch, nonce: 'dispatch-nonce-1' });
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ nonce: 'dispatch-nonce-1' });
  });

  it('a trailing slash on the job URL is not doubled', async () => {
    const { fetch, calls } = fakeFetch(exchangeResponse());
    await exchangeForJobToken(`${JOB_URL}/`, identity, { fetch });
    expect(calls[0].url).toBe('https://scms.test/v1/jobs/job-1/token/exchange');
  });

  it('exchange returns access_token and expires_in', async () => {
    const { fetch } = fakeFetch(exchangeResponse());
    expect(await exchangeForJobToken(JOB_URL, identity, { fetch })).toEqual({
      token: JOB_TOKEN,
      expiresIn: 3600,
    });
  });

  it('401, 403, 404 throw TokenExchangeRefused with the status; 500, 503, 429 and a network error throw a plain Error', async () => {
    for (const status of [401, 403, 404]) {
      const { fetch } = fakeFetch(exchangeResponse(status, { status, message: 'no' }));
      const thrown = await exchangeForJobToken(JOB_URL, identity, { fetch }).catch((e) => e);
      expect(thrown, String(status)).toBeInstanceOf(TokenExchangeRefused);
      expect((thrown as TokenExchangeRefused).status).toBe(status);
    }
    for (const status of [500, 503, 429]) {
      const { fetch } = fakeFetch(exchangeResponse(status, { status, message: 'later' }));
      const thrown = await exchangeForJobToken(JOB_URL, identity, { fetch }).catch((e) => e);
      expect(thrown, String(status)).toBeInstanceOf(Error);
      expect(thrown, String(status)).not.toBeInstanceOf(TokenExchangeRefused);
    }
    const down = fakeFetch(() => {
      throw new TypeError('fetch failed');
    });
    const thrown = await exchangeForJobToken(JOB_URL, identity, { fetch: down.fetch }).catch(
      (e) => e,
    );
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(TokenExchangeRefused);
  });

  it('a 200 without an access token is a plain (retryable) Error', async () => {
    const { fetch } = fakeFetch(exchangeResponse(200, { token_type: 'Bearer' }));
    const thrown = await exchangeForJobToken(JOB_URL, identity, { fetch }).catch((e) => e);
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(TokenExchangeRefused);
  });

  it('IdentityUnavailable from the identity source passes through', async () => {
    const { fetch, calls } = fakeFetch(exchangeResponse());
    const unavailable = vi.fn(async () => {
      throw new IdentityUnavailable('metadata server unreachable');
    });
    await expect(exchangeForJobToken(JOB_URL, unavailable, { fetch })).rejects.toBeInstanceOf(
      IdentityUnavailable,
    );
    expect(calls).toHaveLength(0);
  });

  it('a malformed jobUrl throws InvalidJobUrl (permanent), before any call', async () => {
    const { fetch, calls } = fakeFetch(exchangeResponse());
    for (const url of ['not a url', 'ftp://scms.test/v1/jobs/j', 'https://scms.test/v1/x/j']) {
      const thrown = await exchangeForJobToken(url, identity, { fetch }).catch((e) => e);
      expect(thrown, url).toBeInstanceOf(InvalidJobUrl);
    }
    expect(calls).toHaveLength(0);
  });

  it('a jobUrl with a query or fragment is refused before any call', async () => {
    for (const url of [
      `${JOB_URL}?next=https://evil.test`,
      `${JOB_URL}#frag`,
      'not a url',
      'ftp://scms.test/v1/jobs/job-1',
      'https://scms.test/v1/works/w-1',
    ]) {
      const { fetch, calls } = fakeFetch(exchangeResponse());
      identity.mockClear();
      await expect(exchangeForJobToken(url, identity, { fetch }), url).rejects.toThrow();
      expect(calls, url).toHaveLength(0);
      expect(identity, url).not.toHaveBeenCalled();
    }
  });

  it('logs and error messages never carry a token', async () => {
    for (const respond of [exchangeResponse(), exchangeResponse(401), exchangeResponse(503)]) {
      const { fetch } = fakeFetch(respond);
      const thrown = await exchangeForJobToken(JOB_URL, identity, { fetch }).catch((e) => e);
      if (thrown instanceof Error) {
        expect(thrown.message).not.toContain(ID_TOKEN);
        expect(thrown.message).not.toContain(JOB_TOKEN);
      }
    }
    const all = JSON.stringify(logged);
    expect(all).not.toContain('sig-identity');
    expect(all).not.toContain('sig-job');
  });
});
