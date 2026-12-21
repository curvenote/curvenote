/* eslint-disable import/no-extraneous-dependencies */
/**
 * GET /v1/sites/:siteName: the loader reads through `withSecureSiteContext` with
 * `privateNotFound`, so a private site is 404 to a caller without `site:read` on it or its site
 * token (the guard's own cases are in scms-server's `context.site.secure.server.spec.ts`). A
 * private site's answer is never cached by the CDN or given CORS headers; a public site's is as
 * before.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SiteRole } from '@curvenote/scms-db';
import { makeUser, routeCtx } from '@curvenote/scms-server/testing';
import { error404 } from '@curvenote/scms-core';

const withSecureSiteContext = vi.fn();
const dbGetSiteContent = vi.fn(async () => null);
const formatSiteWithContentDTO = vi.fn((_ctx: unknown, s: { name: string; private: boolean }) => ({
  name: s.name,
  private: s.private,
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withSecureSiteContext,
    sites: { ...actual.sites, dbGetSiteContent, formatSiteWithContentDTO },
  };
});

vi.mock('app/lib/vercel-cache', async () => await import('../../lib/vercel-cache'));
vi.mock('app/lib/cors', async () => await import('../../lib/cors'));

const { loader } = await import('./v1.sites.$siteName');

const privateSite = { id: 'site-a', name: 'site-a', private: true };
const publicSite = { ...privateSite, private: false };

function args(method = 'GET') {
  return {
    params: { siteName: 'site-a' },
    request: new Request('http://localhost/v1/sites/site-a', {
      method,
      headers: { Origin: 'https://example.org' },
    }),
  } as never;
}

function ctxFor(site: typeof privateSite, role?: SiteRole) {
  const user = role
    ? makeUser({ id: 'user-1', site_roles: [{ site: { id: site.id, name: site.name }, role }] })
    : undefined;
  return routeCtx({ user, curvenote: !!user, site });
}

describe('GET /v1/sites/:siteName loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('asks the site context to answer 404 for a refused private-site read', async () => {
    withSecureSiteContext.mockResolvedValue(ctxFor(publicSite));
    await loader(args());
    expect(withSecureSiteContext).toHaveBeenCalledWith(expect.anything(), {
      privateNotFound: true,
    });
  });

  it('404 for an anonymous caller on a private site, with nothing read', async () => {
    withSecureSiteContext.mockRejectedValue(error404('Site not found'));
    await expect(loader(args())).rejects.toMatchObject({ status: 404 });
    expect(dbGetSiteContent).not.toHaveBeenCalled();
  });

  it('404 for a signed-in user with no role on a private site, with nothing read', async () => {
    withSecureSiteContext.mockRejectedValue(error404('Site not found'));
    await expect(loader(args())).rejects.toMatchObject({ status: 404 });
    expect(formatSiteWithContentDTO).not.toHaveBeenCalled();
  });

  it('the private site for a user with a role on it, privately cached and without CORS', async () => {
    withSecureSiteContext.mockResolvedValue(ctxFor(privateSite, SiteRole.MEMBER));
    const response = await loader(args());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: 'site-a', private: true });
    expect(response.headers.get('Cache-Control')).toMatch(/^private/);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('a public site to anyone, publicly cached with CORS, as before', async () => {
    withSecureSiteContext.mockResolvedValue(ctxFor(publicSite));
    const response = await loader(args());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: 'site-a', private: false });
    expect(response.headers.get('Cache-Control')).toMatch(/^public/);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});
