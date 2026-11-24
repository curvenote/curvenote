/* eslint-disable import/no-extraneous-dependencies */
/**
 * `GET /v1/sites/:siteName/works/:workIdOrSlug/thumbnail` caches publicly only a
 * response that cannot depend on who asked. An anonymous caller gets the published thumbnail (or
 * 404), which the CDN may cache. A request carrying a preview token or a signed-in user
 * may get an unpublished version's thumbnail (who may is proven with real tokens in
 * packages/scms-server/tests/thumbnails/siteWorkThumbnail.test.ts), so its answer must
 * never be stored by a shared cache: `Cache-Control: private, no-store`.
 *
 * The site context and the loader are stand-ins; this proves the route's headers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, any>;

const withInsecureSiteContext = vi.fn();
const thumbnail = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withInsecureSiteContext,
    sites: { ...actual.sites, works: { ...actual.sites.works, thumbnail } },
  };
});

// The `app/` path alias is not resolved under the unit config; the real module, by relative path
vi.mock('app/lib/vercel-cache', async () => await import('../../lib/vercel-cache'));
vi.mock('app/lib/work-segment-probe', async () => await import('../../lib/work-segment-probe'));

const { loader } = await import('./v1.sites.$siteName.works.$workIdOrSlug.thumbnail');

const WORK = '0198a1b2-0000-7000-8000-000000000001';
const noAuth = { user: false, handshake: false, curvenote: false, preview: false, site: false };

function ctx(authorized: Partial<Row> = {}, site: Row = { private: false }) {
  return { site: { name: 'test-site', ...site }, authorized: { ...noAuth, ...authorized } };
}

async function get(query = '') {
  return (await loader({
    params: { siteName: 'test-site', workIdOrSlug: WORK },
    request: new Request(`https://scms.test/v1/sites/test-site/works/${WORK}/thumbnail${query}`),
    context: {},
  } as any)) as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  thumbnail.mockResolvedValue(new Uint8Array([1, 2, 3]));
});

describe('GET /v1/sites/:siteName/works/:workIdOrSlug/thumbnail: caching', () => {
  it('anonymous, a thumbnail: cached publicly', async () => {
    withInsecureSiteContext.mockResolvedValue(ctx());
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toMatch(/^public, /);
    expect(response.headers.get('Cache-Control')).toContain('s-maxage=3600');
  });

  it('with a preview token, the thumbnail is not publicly cacheable (private, no-store)', async () => {
    withInsecureSiteContext.mockResolvedValue(ctx({ preview: true }));
    const response = await get('?preview=a-token');
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('for a signed-in user, the thumbnail is not publicly cacheable (private, no-store)', async () => {
    withInsecureSiteContext.mockResolvedValue(ctx({ user: true }));
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('a 404 answered to a preview token or a signed-in user is not publicly cacheable either', async () => {
    thumbnail.mockResolvedValue(undefined);
    withInsecureSiteContext.mockResolvedValue(ctx({ user: true }));
    const response = await get();
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('anonymous, no thumbnail: the public 404 burst cache', async () => {
    thumbnail.mockResolvedValue(undefined);
    withInsecureSiteContext.mockResolvedValue(ctx());
    const response = await get();
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toMatch(/^public, /);
  });
});
