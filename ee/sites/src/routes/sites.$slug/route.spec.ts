// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePrisma, routeRow } from '../../backend/sitesRouter/testing.js';

const mocks = vi.hoisted(() => ({ prisma: undefined as any }));
vi.mock('@curvenote/scms-server', () => ({ getPrismaClient: async () => mocks.prisma }));

import { loader } from './route.js';
import { sitesRouterTarget } from '../../backend/sitesRouter/redirect.js';

/** Calls the loader as React Router would for this path (params decoded, request raw). */
async function visit(path: string) {
  const request = new Request(`https://workspace.example.org${path}`);
  const { pathname } = new URL(request.url);
  const [, , slug = '', ...rest] = pathname.split('/');
  const params = { slug: decodeURIComponent(slug), '*': decodeURIComponent(rest.join('/')) };
  return loader({ request, params, context: {} } as any);
}

beforeEach(() => {
  mocks.prisma = fakePrisma({
    objects: [
      routeRow('smith', { slug: 'smith', domain: 'smith.example.org' }),
      routeRow('broken', { slug: 'broken', domain: 'https://evil.example.com' }),
    ],
  });
});

describe('sites router redirect', () => {
  it.each([
    ['/sites/smith', 'https://smith.example.org/'],
    ['/sites/smith/', 'https://smith.example.org/'],
    [
      '/sites/smith/papers/2024/one?tab=figures&x=1',
      'https://smith.example.org/papers/2024/one?tab=figures&x=1',
    ],
    ['/sites/SMITH/about', 'https://smith.example.org/about'],
    ['/sites/smith/a%20b%3Fc', 'https://smith.example.org/a%20b%3Fc'],
  ])('redirects %s to %s with a 302', async (path, target) => {
    const response = await visit(path);

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(target);
  });

  it('looks the slug up by id with the sites-router type', async () => {
    await visit('/sites/Smith');

    expect(mocks.prisma.object.findUnique).toHaveBeenCalledWith({
      where: { id: 'sites-router:smith', type: 'sites-router' },
    });
  });

  it.each(['/sites/nobody', '/sites/nobody/x', '/sites/broken'])(
    'answers 404 for %s (unknown slug or invalid data)',
    async (path) => {
      const response = await visit(path);

      expect(response.status).toBe(404);
      expect(response.headers.get('Location')).toBeNull();
    },
  );

  it.each([
    '/sites/smith//evil.example.com',
    '/sites/smith/%2F%2Fevil.example.com',
    '/sites/smith/%2f%2fevil.example.com/x',
    '/sites/smith/..%2F..%2Fevil.example.com',
    '/sites/smith/%5C%5Cevil.example.com',
    '/sites/smith/https://evil.example.com/',
    '/sites/smith/https:evil.example.com',
    '/sites/smith/javascript:alert(1)',
    '/sites/smith/@evil.example.com',
  ])('keeps %s on the route domain', async (path) => {
    const response = await visit(path);

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('Location')!);
    expect(location.protocol).toBe('https:');
    expect(location.host).toBe('smith.example.org');
  });

  it.each([
    '/sites/smith/../../../evil.example.com',
    '/sites/smith/%2e%2e/%2e%2e/evil.example.com',
  ])('never reaches the route for %s: the URL parser resolves the dots first', async (path) => {
    const response = await visit(path);

    expect(response.status).toBe(404);
    expect(mocks.prisma.object.findUnique).not.toHaveBeenCalled();
  });
});

describe('sitesRouterTarget', () => {
  it.each([
    ['../../evil.example.com', 'https://smith.example.org/evil.example.com'],
    ['a/../../b', 'https://smith.example.org/b'],
    ['//evil.example.com/x', 'https://smith.example.org/evil.example.com/x'],
    ['\\\\evil.example.com', 'https://smith.example.org/evil.example.com'],
  ])('resolves %j under the domain root', (rest, target) => {
    expect(sitesRouterTarget('smith.example.org', rest, '')).toBe(target);
  });
});
