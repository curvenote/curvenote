/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateKeyPairSync } from 'crypto';
import jwt from 'jsonwebtoken';

const withContext = vi.fn();
const listSitesWithContent = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withContext,
    sites: { ...actual.sites, listSitesWithContent },
  };
});

const { loader } = await import('./v1.sites');

const SUBJECT = 'curvenote.private.site';
const HOSTNAME = 'journal.example.org';
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const otherKey = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
}).privateKey;

/** The token the theme sends with its hostname lookup (themes/apps/theme generateHostnameToken). */
function hostnameToken(hostname = HOSTNAME, key = privateKey) {
  return jwt.sign({ sub: SUBJECT, iss: hostname, aud: 'http://localhost/v1/', hostname }, key, {
    algorithm: 'RS256',
    expiresIn: 60,
  });
}

function site(name: string, isPrivate: boolean) {
  return { name, private: isPrivate };
}

function args(token?: string) {
  return {
    params: {},
    request: new Request(`http://localhost/v1/sites?hostname=${HOSTNAME}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),
  } as never;
}

async function names(response: Response) {
  const body = (await response.json()) as { items: { name: string }[] };
  return body.items.map((item) => item.name);
}

describe('GET /v1/sites?hostname= loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withContext.mockResolvedValue({
      // config holds the key with escaped newlines, as it comes from the environment
      $config: {
        api: {
          propertyPublicKey: publicKey.replace(/\n/g, '\\n'),
          privateSiteClaimSubject: SUBJECT,
        },
      },
    });
  });

  it('looks the site up by hostname', async () => {
    listSitesWithContent.mockResolvedValue({ items: [], links: {} });
    await loader(args());
    expect(listSitesWithContent).toHaveBeenCalledWith(expect.anything(), {
      domains: { some: { hostname: HOSTNAME } },
    });
  });

  it("doesn't return a private site to an anonymous caller", async () => {
    listSitesWithContent.mockResolvedValue({ items: [site('private', true)], links: {} });
    const response = await loader(args());
    expect(await names(response)).toEqual([]);
    expect(response.headers.get('Cache-Control')).toMatch(/^private/);
  });

  it('returns a private site to a caller with a private-site token for its hostname', async () => {
    listSitesWithContent.mockResolvedValue({ items: [site('private', true)], links: {} });
    const response = await loader(args(hostnameToken()));
    expect(await names(response)).toEqual(['private']);
    expect(response.headers.get('Cache-Control')).toMatch(/^private/);
  });

  it("doesn't return a private site for a token naming another hostname", async () => {
    listSitesWithContent.mockResolvedValue({ items: [site('private', true)], links: {} });
    const response = await loader(args(hostnameToken('other.example.org')));
    expect(await names(response)).toEqual([]);
  });

  it("doesn't return a private site for a token signed with another key", async () => {
    listSitesWithContent.mockResolvedValue({ items: [site('private', true)], links: {} });
    const response = await loader(args(hostnameToken(HOSTNAME, otherKey)));
    expect(await names(response)).toEqual([]);
  });

  it("doesn't return a private site for a token that isn't a JWT", async () => {
    listSitesWithContent.mockResolvedValue({ items: [site('private', true)], links: {} });
    const response = await loader(args('not-a-real-token'));
    expect(await names(response)).toEqual([]);
  });

  it('returns a public site to an anonymous caller, cacheable by the CDN', async () => {
    listSitesWithContent.mockResolvedValue({ items: [site('public', false)], links: {} });
    const response = await loader(args());
    expect(await names(response)).toEqual(['public']);
    expect(response.headers.get('Cache-Control')).toMatch(/^public, .*s-maxage=/);
  });
});
