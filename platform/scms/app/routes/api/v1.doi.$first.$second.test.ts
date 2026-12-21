/* eslint-disable import/no-extraneous-dependencies */
/**
 * Unit tests for `GET /v1/doi/:first/:second`.
 *
 * Covers context error propagation, DOI param validation and URL decoding,
 * optional `tag` query trimming, public Cache-Control presets on 200 and
 * re-emitted 404 responses (preserving body, statusText, and original headers),
 * and non-404 error propagation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  NOT_FOUND_PUBLIC_BURST,
  SEMI_STATIC_BURST_PROTECTION,
  vercelCacheHeaders,
} from '../../lib/vercel-cache';

const withContext = vi.fn();
const doiResolve = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withContext: (...args: unknown[]) => withContext(...args),
    doi: {
      ...actual.doi,
      resolve: (...args: unknown[]) => doiResolve(...args),
    },
  };
});

// The `app/` path alias is not resolved under the unit config; use the real module by relative path
vi.mock('app/lib/vercel-cache', async () => await import('../../lib/vercel-cache'));

const { loader } = await import('./v1.doi.$first.$second');

const EXPECTED_PUBLIC_CACHE = vercelCacheHeaders(SEMI_STATIC_BURST_PROTECTION)['Cache-Control'];
const EXPECTED_PUBLIC_404_CACHE = vercelCacheHeaders(NOT_FOUND_PUBLIC_BURST)['Cache-Control'];

const SAMPLE_DTO = {
  id: 'work-1',
  doi: '10.1234/example-doi',
  title: 'Example Work',
};

function makeCtx() {
  return {
    $config: {},
  };
}

function makeArgs(
  options: {
    first?: string;
    second?: string;
    query?: string;
  } = {},
) {
  const first = 'first' in options ? options.first : '10.1234';
  const second = 'second' in options ? options.second : 'example-doi';
  const query = options.query ?? '';
  return {
    request: new Request(`http://localhost/v1/doi/${first ?? ''}/${second ?? ''}${query}`, {
      method: 'GET',
    }),
    params: {
      ...(first !== undefined ? { first } : {}),
      ...(second !== undefined ? { second } : {}),
    },
    context: {},
  } as never;
}

describe('v1.doi.$first.$second', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withContext.mockResolvedValue(makeCtx());
    doiResolve.mockResolvedValue(SAMPLE_DTO);
  });

  it('propagates errors from withContext without calling doi.resolve', async () => {
    withContext.mockRejectedValue(
      new Response('Service Unavailable', { status: 503, statusText: 'Service Unavailable' }),
    );
    const args = makeArgs();

    await expect(loader(args)).rejects.toMatchObject({ status: 503 });
    expect(withContext).toHaveBeenCalledWith(args);
    expect(doiResolve).not.toHaveBeenCalled();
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

    expect(doiResolve).not.toHaveBeenCalled();
  });

  it('decodes DOI params, resolves the DOI, and sets semi-static cache headers', async () => {
    const ctx = makeCtx();
    withContext.mockResolvedValue(ctx);

    const response = await loader(makeArgs({ first: '10.1234%2E5', second: '2026%2Fv1.0' }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(SAMPLE_DTO);
    expect(doiResolve).toHaveBeenCalledWith(ctx, '10.1234.5/2026/v1.0', undefined);
    expect(response.headers.get('Cache-Control')).toBe(EXPECTED_PUBLIC_CACHE);
  });

  it('trims a non-empty tag query param and forwards it to doi.resolve', async () => {
    const ctx = makeCtx();
    withContext.mockResolvedValue(ctx);

    await loader(makeArgs({ query: '?tag=%20peer-reviewed%20' }));

    expect(doiResolve).toHaveBeenCalledWith(ctx, '10.1234/example-doi', { tag: 'peer-reviewed' });
  });

  it('treats a whitespace-only tag query param as absent', async () => {
    const ctx = makeCtx();
    withContext.mockResolvedValue(ctx);

    await loader(makeArgs({ query: '?tag=%20%20' }));

    expect(doiResolve).toHaveBeenCalledWith(ctx, '10.1234/example-doi', undefined);
  });

  it('re-emits a 404 Response from doi.resolve with public 404 burst cache headers, preserving body, statusText, and original headers', async () => {
    doiResolve.mockRejectedValue(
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
  });

  it('re-throws non-404 Response errors without adding 404 cache headers', async () => {
    const upstreamError = new Response('Upstream failure', {
      status: 500,
      statusText: 'Internal Server Error',
    });
    doiResolve.mockRejectedValue(upstreamError);

    const thrown = await loader(makeArgs()).catch((err: unknown) => err);

    expect(thrown).toBe(upstreamError);
    expect((thrown as Response).status).toBe(500);
    expect((thrown as Response).headers.get('Cache-Control')).toBeNull();
  });

  it('re-throws non-Response errors unchanged', async () => {
    const boom = new Error('database unavailable');
    doiResolve.mockRejectedValue(boom);

    await expect(loader(makeArgs())).rejects.toBe(boom);
  });
});
