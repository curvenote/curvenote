/**
 * `withSecureSiteContext` reads: a public site is open to anyone; a private site needs `site:read`
 * on it or its theme's site token. With `{ privateNotFound: true }` (GET /v1/sites/:siteName) a refused read of a private site answers 404, so it doesn't confirm the site exists.
 *
 * `withContext` is mocked to return a real `Context`, signed in by the real verifier from a real
 * signed token where the case has a user; the access check is the real one.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, vi, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { SiteRole } from '@curvenote/scms-db';
import { Context } from './context.server.js';
import { fakePrisma, makeUser, testConfig, userToken, type FixtureUser } from '../testing/index.js';

const withContext = vi.fn();
const dbGetSite = vi.fn();
const state = vi.hoisted(() => ({ prisma: undefined as unknown }));

vi.mock('./context.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    withContext: (...args: unknown[]) => withContext(...args),
  };
});

vi.mock('./prisma.server.js', () => ({
  getPrismaClient: async () => state.prisma,
}));

vi.mock('./loaders/sites/get.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    dbGetSite: (...args: unknown[]) => dbGetSite(...args),
  };
});

import { withSecureSiteContext } from './context.site.secure.server.js';

const SITE_KEY = 'test-private-site-key';
const SITE_SUBJECT = 'test-private-site-subject';
const config = testConfig({
  api: { propertyPublicKey: SITE_KEY, privateSiteClaimSubject: SITE_SUBJECT },
});

const privateSite = {
  id: 'site-a',
  name: 'site-a',
  private: true,
  restricted: true,
  metadata: { title: 'Site A' },
};
const publicSite = { ...privateSite, private: false, restricted: false };

function siteArgs(authorization?: string, method = 'GET') {
  return {
    params: { siteName: 'site-a' },
    request: new Request('https://example.com/v1/sites/site-a', {
      method,
      headers: authorization ? { Authorization: authorization } : {},
    }),
  } as any;
}

function userWithRole(role?: SiteRole) {
  return makeUser({
    id: 'user-1',
    site_roles: role ? [{ site: { id: 'site-a', name: 'site-a' }, role }] : [],
  });
}

/** A real `Context` for the request; signed in with a CLI token when there is a user. */
async function contextFor(request: Request, user?: FixtureUser) {
  state.prisma = fakePrisma({ users: user ? [user] : [] });
  const ctx = new Context(config, {} as any, {} as any, request);
  if (user) await ctx.verifyCurvenoteSessionToken(userToken(user));
  return ctx;
}

/** A private site's token as its theme signs it. */
function siteToken(name = 'site-a') {
  return jwt.sign({ sub: SITE_SUBJECT, aud: 'theme', name }, SITE_KEY, { algorithm: 'HS256' });
}

async function read(opts: { user?: FixtureUser; authorization?: string; method?: string } = {}) {
  const a = siteArgs(
    opts.authorization ?? (opts.user ? `Bearer ${userToken(opts.user)}` : undefined),
    opts.method,
  );
  withContext.mockResolvedValue(await contextFor(a.request, opts.user));
  return withSecureSiteContext(a, { privateNotFound: true });
}

beforeEach(() => {
  vi.clearAllMocks();
  dbGetSite.mockResolvedValue(privateSite);
});

describe('withSecureSiteContext with privateNotFound, private site', () => {
  test('404 for an anonymous caller', async () => {
    await expect(read()).rejects.toMatchObject({ status: 404 });
  });

  test('404 for a signed-in user with no role on the site', async () => {
    await expect(read({ user: userWithRole() })).rejects.toMatchObject({ status: 404 });
  });

  test('404 for a site submitter, who holds no site:read', async () => {
    await expect(read({ user: userWithRole(SiteRole.SUBMITTER) })).rejects.toMatchObject({
      status: 404,
    });
  });

  test('404 for a site token signed for another site', async () => {
    await expect(read({ authorization: `Bearer ${siteToken('site-b')}` })).rejects.toMatchObject({
      status: 404,
    });
  });

  test('404 for an anonymous preflight', async () => {
    await expect(read({ method: 'OPTIONS' })).rejects.toMatchObject({ status: 404 });
  });

  test('the site for a site member, who holds site:read', async () => {
    const ctx = await read({ user: userWithRole(SiteRole.MEMBER) });
    expect(ctx.site.id).toBe('site-a');
  });

  test("the site for its theme's site token", async () => {
    const ctx = await read({ authorization: `Bearer ${siteToken()}` });
    expect(ctx.site.id).toBe('site-a');
    expect(ctx.authorized.site).toBe(true);
  });
});

describe('withSecureSiteContext with privateNotFound, public site', () => {
  beforeEach(() => {
    dbGetSite.mockResolvedValue(publicSite);
  });

  test('the site for an anonymous caller', async () => {
    const ctx = await read();
    expect(ctx.site.id).toBe('site-a');
  });

  test('the site for a signed-in user with no role on it', async () => {
    const ctx = await read({ user: userWithRole() });
    expect(ctx.site.id).toBe('site-a');
  });
});

describe('withSecureSiteContext without privateNotFound', () => {
  test('401 for an anonymous read of a private site, as before', async () => {
    const a = siteArgs();
    withContext.mockResolvedValue(await contextFor(a.request));
    await expect(withSecureSiteContext(a)).rejects.toMatchObject({ status: 401 });
  });
});

test('404 for an unknown site', async () => {
  dbGetSite.mockResolvedValue(null);
  await expect(read()).rejects.toMatchObject({ status: 404 });
});
