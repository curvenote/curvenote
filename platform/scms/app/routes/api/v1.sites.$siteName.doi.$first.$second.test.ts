/* eslint-disable import/no-extraneous-dependencies */
/**
 * Unit tests for `GET /v1/sites/:siteName/doi/:first/:second`.
 *
 * Covers site context error propagation, CORS preflight and headers on public vs.
 * private sites, external site 405 guard, DOI param validation and URL decoding,
 * optional `tag` query trimming, public/private Cache-Control presets on 200 and
 * re-emitted 404 responses, and non-404 error propagation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  NOT_FOUND_PUBLIC_BURST,
  PRIVATE_CACHE_OPTIONS,
  SEMI_STATIC_BURST_PROTECTION,
  vercelCacheHeaders,
} from '../../lib/vercel-cache';

const withSecureSiteContext = vi.fn();
const sitesDoi = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withSecureSiteContext: (...args: unknown[]) => withSecureSiteContext(...args),
    sites: {
      ...actual.sites,
      doi: (...args: unknown[]) => sitesDoi(...args),
    },
  };
});

// The `app/` path alias is not resolved under the unit config; use the real modules by relative path
vi.mock('app/lib/vercel-cache', async () => await import('../../lib/vercel-cache'));
vi.mock('app/lib/cors', async () => await import('../../lib/cors'));

const { loader } = await import('./v1.sites.$siteName.doi.$first.$second');

const EXPECTED_PUBLIC_CACHE = vercelCacheHeaders(SEMI_STATIC_BURST_PROTECTION)['Cache-Control'];
const EXPECTED_PRIVATE_CACHE = vercelCacheHeaders(PRIVATE_CACHE_OPTIONS)['Cache-Control'];
const EXPECTED_PUBLIC_404_CACHE = vercelCacheHeaders(NOT_FOUND_PUBLIC_BURST)['Cache-Control'];

const SAMPLE_DTO = {
  id: 'work-1',
  doi: '10.1234/example-doi',
  title: 'Example Work',
};

function makeCtx(siteOverrides: { private?: boolean; external?: boolean } = {}) {
  return {
    site: {
      id: 'site-1',
      name: 'test-site',
      private: false,
      external: false,
      ...siteOverrides,
    },
  };
}

function makeArgs(
  options: {
    method?: string;
    first?: string;
    second?: string;
    query?: string;
  } = {},
) {
  const first = 'first' in options ? options.first : '10.1234';
  const second = 'second' in options ? options.second : 'example-doi';
  const query = options.query ?? '';
  return {
    request: new Request(
      `http://localhost/v1/sites/test-site/doi/${first ?? ''}/${second ?? ''}${query}`,
      { method: options.method ?? 'GET' },
    ),
    params: {
      siteName: 'test-site',
      ...(first !== undefined ? { first } : {}),
      ...(second !== undefined ? { second } : {}),
    },
    context: {},
  } as never;
}

describe('v1.sites.$siteName.doi.$first.$second', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withSecureSiteContext.mockResolvedValue(makeCtx());
    sitesDoi.mockResolvedValue(SAMPLE_DTO);
  });

  it('propagates errors from withSecureSiteContext without calling sites.doi', async () => {
    withSecureSiteContext.mockRejectedValue(
      new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' }),
    );
    const args = makeArgs();

    await expect(loader(args)).rejects.toMatchObject({ status: 401 });
    expect(withSecureSiteContext).toHaveBeenCalledWith(args);
    expect(sitesDoi).not.toHaveBeenCalled();
  });

  it('answers OPTIONS preflight with 204 and CORS headers on a public site without calling sites.doi', async () => {
    const response = await loader(makeArgs({ method: 'OPTIONS' }));

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('GET, HEAD, OPTIONS');
    expect(sitesDoi).not.toHaveBeenCalled();
  });

  it('answers OPTIONS preflight with 204 and no CORS headers on a private site', async () => {
    withSecureSiteContext.mockResolvedValue(makeCtx({ private: true }));

    const response = await loader(makeArgs({ method: 'OPTIONS' }));

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Access-Control-Allow-Methods')).toBeNull();
    expect(sitesDoi).not.toHaveBeenCalled();
  });

  it('throws 405 for external sites without calling sites.doi', async () => {
    withSecureSiteContext.mockResolvedValue(makeCtx({ external: true }));

    const thrown = await loader(makeArgs()).catch((err: unknown) => err);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(405);
    expect(await (thrown as Response).text()).toContain('External sites do not accept submissions');
    expect((thrown as Response).headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(sitesDoi).not.toHaveBeenCalled();
  });

  it('throws 400 when first or second DOI param is missing', async () => {
    const missingFirst = await loader(makeArgs({ first: '' })).catch((err: unknown) => err);
    expect(missingFirst).toBeInstanceOf(Response);
    expect((missingFirst as Response).status).toBe(400);
    expect(await (missingFirst as Response).text()).toContain('Malformed DOI params');

    const missingSecond = await loader(makeArgs({ second: undefined })).catch(
      (err: unknown) => err,
    );
    expect(missingSecond).toBeInstanceOf(Response);
    expect((missingSecond as Response).status).toBe(400);
    expect(await (missingSecond as Response).text()).toContain('Malformed DOI params');

    expect(sitesDoi).not.toHaveBeenCalled();
  });

  it('decodes DOI params, resolves on a public site, and sets semi-static cache and CORS headers', async () => {
    const ctx = makeCtx({ private: false });
    withSecureSiteContext.mockResolvedValue(ctx);

    const response = await loader(makeArgs({ first: '10.1234', second: '2026%2Fv1.0' }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(SAMPLE_DTO);
    expect(sitesDoi).toHaveBeenCalledWith(ctx, '10.1234/2026/v1.0', undefined);
    expect(response.headers.get('Cache-Control')).toBe(EXPECTED_PUBLIC_CACHE);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('GET, HEAD, OPTIONS');
  });

  it('uses private cache headers and omits CORS headers on a private site', async () => {
    const ctx = makeCtx({ private: true });
    withSecureSiteContext.mockResolvedValue(ctx);

    const response = await loader(makeArgs());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(SAMPLE_DTO);
    expect(response.headers.get('Cache-Control')).toBe(EXPECTED_PRIVATE_CACHE);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Access-Control-Allow-Methods')).toBeNull();
  });

  it('trims a non-empty tag query param and forwards it to sites.doi', async () => {
    const ctx = makeCtx();
    withSecureSiteContext.mockResolvedValue(ctx);

    await loader(makeArgs({ query: '?tag=%20peer-reviewed%20' }));

    expect(sitesDoi).toHaveBeenCalledWith(ctx, '10.1234/example-doi', { tag: 'peer-reviewed' });
  });

  it('treats a whitespace-only tag query param as absent', async () => {
    const ctx = makeCtx();
    withSecureSiteContext.mockResolvedValue(ctx);

    await loader(makeArgs({ query: '?tag=%20%20' }));

    expect(sitesDoi).toHaveBeenCalledWith(ctx, '10.1234/example-doi', undefined);
  });

  it('re-emits a 404 Response from sites.doi with public 404 burst cache and CORS headers, preserving body and headers', async () => {
    sitesDoi.mockRejectedValue(
      new Response(JSON.stringify({ message: 'DOI not found' }), {
        status: 404,
        statusText: 'DOI Not Found',
        headers: {
          'Content-Type': 'application/json',
          'X-Test-Header': 'preserved',
        },
      }),
    );

    const response = await loader(makeArgs());

    expect(response.status).toBe(404);
    expect(response.statusText).toBe('DOI Not Found');
    expect(await response.json()).toEqual({ message: 'DOI not found' });
    expect(response.headers.get('Content-Type')).toBe('application/json');
    expect(response.headers.get('X-Test-Header')).toBe('preserved');
    expect(response.headers.get('Cache-Control')).toBe(EXPECTED_PUBLIC_404_CACHE);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('re-emits a 404 Response on a private site with private cache headers and no CORS headers', async () => {
    withSecureSiteContext.mockResolvedValue(makeCtx({ private: true }));
    sitesDoi.mockRejectedValue(
      new Response('No matching tag', {
        status: 404,
        statusText: 'Not Found',
      }),
    );

    const response = await loader(makeArgs({ query: '?tag=missing' }));

    expect(response.status).toBe(404);
    expect(response.statusText).toBe('Not Found');
    expect(await response.text()).toBe('No matching tag');
    expect(response.headers.get('Cache-Control')).toBe(EXPECTED_PRIVATE_CACHE);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('re-throws non-404 Response errors with CORS headers on public sites without adding 404 cache headers', async () => {
    sitesDoi.mockRejectedValue(
      new Response('Upstream failure', { status: 500, statusText: 'Internal Server Error' }),
    );

    const thrown = await loader(makeArgs()).catch((err: unknown) => err);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(500);
    expect((thrown as Response).headers.get('Cache-Control')).toBeNull();
    expect((thrown as Response).headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('re-throws non-Response errors unchanged', async () => {
    const boom = new Error('database unavailable');
    sitesDoi.mockRejectedValue(boom);

    await expect(loader(makeArgs())).rejects.toBe(boom);
  });
});
