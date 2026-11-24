/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /v1/sites/:siteName/sign: route wiring for the prefix binding.
 *
 * The wrapper and `sites.assertSignablePrefixForSite` are mocked with plain values, so these tests
 * only prove the route asks the helper before signing, signs nothing when it refuses, and signs the
 * URL the helper returns (the normalized prefix), not the caller's string. Which prefixes a caller
 * may sign is proven with real signed credentials in
 * packages/scms-server/tests/sites/signAccess.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const withSecureSiteContext = vi.fn();
const assertSignablePrefixForSite = vi.fn();
const getSignedCDNQuery = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withSecureSiteContext,
    getSignedCDNQuery,
    sites: { ...actual.sites, assertSignablePrefixForSite },
  };
});

const { action } = await import('./v1.sites.$siteName.sign');

const KEY = '0190c3a4-0000-7000-8000-000000000001';

function args(baseUrl: string) {
  return {
    params: { siteName: 'test-site' },
    request: new Request('http://localhost/v1/sites/test-site/sign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl }),
    }),
  } as never;
}

describe('/v1/sites/:siteName/sign prefix binding wiring', () => {
  const ctx = { site: { id: 'site-1', name: 'test-site', private: true } };

  beforeEach(() => {
    vi.clearAllMocks();
    withSecureSiteContext.mockResolvedValue(ctx);
    getSignedCDNQuery.mockReturnValue('URLPrefix=abc&Expires=1&KeyName=k&Signature=s');
  });

  it('signs the prefix the helper returns, as plain text', async () => {
    assertSignablePrefixForSite.mockResolvedValue(`https://prv.example.com/${KEY}/`);
    const result = await action(args(`https://prv.example.com/${KEY}`));
    expect(assertSignablePrefixForSite).toHaveBeenCalledWith(ctx, `https://prv.example.com/${KEY}`);
    expect(getSignedCDNQuery).toHaveBeenCalledWith(ctx, `https://prv.example.com/${KEY}/`);
    expect(result).toBe('URLPrefix=abc&Expires=1&KeyName=k&Signature=s');
  });

  it('a refused prefix is not signed', async () => {
    assertSignablePrefixForSite.mockRejectedValue(new Response(null, { status: 403 }));
    const thrown = await action(args('https://prv.example.com/')).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(403);
    expect(getSignedCDNQuery).not.toHaveBeenCalled();
  });

  it('a public site is still a 404, before the helper', async () => {
    withSecureSiteContext.mockResolvedValue({ site: { ...ctx.site, private: false } });
    const thrown = await action(args(`https://prv.example.com/${KEY}/`)).catch((e: unknown) => e);
    expect((thrown as Response).status).toBe(404);
    expect(assertSignablePrefixForSite).not.toHaveBeenCalled();
    expect(getSignedCDNQuery).not.toHaveBeenCalled();
  });
});
