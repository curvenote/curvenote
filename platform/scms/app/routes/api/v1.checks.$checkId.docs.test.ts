/* eslint-disable import/no-extraneous-dependencies */
/**
 * GET /v1/checks/:checkId/docs proxies checks.curvenote.com. A thrown fetch (DNS failure,
 * TLS error, egress blocked) must answer a clean 404 like the non-ok path, not an
 * unhandled 500 leaking the raw error. `withContext` is mocked: the fetch
 * behaviour is what these tests prove.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const withContext = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return { ...actual, withContext };
});

const { loader } = await import('./v1.checks.$checkId.docs');

function get(checkId: string | undefined) {
  return {
    params: { checkId },
    request: new Request(`http://localhost/v1/checks/${checkId ?? ''}/docs`),
  } as never;
}

describe('GET /v1/checks/:checkId/docs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withContext.mockResolvedValue({ user: null });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('a thrown fetch answers 404, not an unhandled 500', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    const resp = await loader(get('authors-exist'));
    expect(resp.status).toBe(404);
    const body = await resp.json();
    expect(body.status).toBe(404);
    expect(body.message).not.toContain('fetch failed');
  });

  it('a non-ok response answers 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 502 })),
    );
    const resp = await loader(get('authors-exist'));
    expect(resp.status).toBe(404);
  });

  it('an ok response is proxied through', async () => {
    const doc = { kind: 'page', frontmatter: {}, mdast: {} };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(doc)),
    );
    const resp = await loader(get('authors-exist'));
    expect(resp.status).toBe(200);
    expect(await resp.json()).toEqual(doc);
  });

  it.each(['../escape', 'a/b', '..%2F'])(
    'a checkId with path segments (%s) is refused',
    async (checkId) => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const resp = await loader(get(decodeURIComponent(checkId)));
      expect(resp.status).toBe(404);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});
