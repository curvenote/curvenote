// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePrisma, routeRow } from './testing.js';

const mocks = vi.hoisted(() => ({ prisma: undefined as any }));
vi.mock('@curvenote/scms-server', () => ({ getPrismaClient: async () => mocks.prisma }));

import {
  SitesRouterError,
  checkDomains,
  createSitesRoute,
  deleteSitesRoute,
  getSitesRoute,
  listSitesRoutes,
  updateSitesRoute,
} from './db.server.js';
import { domainSchema, slugSchema } from './validate.js';

beforeEach(() => {
  mocks.prisma = fakePrisma();
});

describe('slug and domain validation', () => {
  it.each([
    ['  Smith-Lab ', 'smith-lab'],
    ['lab_2', 'lab_2'],
  ])('accepts slug %j as %j', (input, slug) => {
    expect(slugSchema.parse(input)).toBe(slug);
  });

  it.each(['', 'smith lab', 'smith/lab', 'smith.lab', '../x', 'smith%2flab'])(
    'rejects slug %j',
    (input) => {
      expect(slugSchema.safeParse(input).success).toBe(false);
    },
  );

  it.each([
    [' Smith.Example.ORG ', 'smith.example.org'],
    ['lab.example.net', 'lab.example.net'],
  ])('accepts domain %j as %j', (input, domain) => {
    expect(domainSchema.parse(input)).toBe(domain);
  });

  it.each([
    'https://lab.example.org',
    'lab.example.org/path',
    'lab.example.org:8080',
    'user@lab.example.org',
    'localhost',
    'lab.example.org.',
    '',
  ])('rejects domain %j', (input) => {
    expect(domainSchema.safeParse(input).success).toBe(false);
  });
});

describe('createSitesRoute', () => {
  it('stores a sites-router row keyed by the normalized slug', async () => {
    const route = await createSitesRoute(' Smith ', 'Smith.Example.org', 'user-1');

    expect(route).toEqual({ slug: 'smith', domain: 'smith.example.org' });
    const row = mocks.prisma.objects.get('sites-router:smith');
    expect(row).toMatchObject({
      type: 'sites-router',
      created_by_id: 'user-1',
      data: { slug: 'smith', domain: 'smith.example.org' },
      occ: 0,
    });
    expect(row.date_created).toBe(row.date_modified);
  });

  it('fails cleanly when the slug is taken', async () => {
    await createSitesRoute('smith', 'smith.example.org', 'user-1');

    await expect(createSitesRoute('SMITH', 'other.example.org', 'user-1')).rejects.toThrow(
      new SitesRouterError('A route for /sites/smith already exists'),
    );
    expect(mocks.prisma.object.create).toHaveBeenCalledTimes(1);
  });

  it('says the slug is taken when a concurrent create wins the race (P2002)', async () => {
    mocks.prisma = fakePrisma({
      objects: [routeRow('smith', { slug: 'smith', domain: 'smith.example.org' })],
    });
    mocks.prisma.object.findUnique.mockResolvedValueOnce(null);

    await expect(createSitesRoute('smith', 'other.example.org', 'user-1')).rejects.toThrow(
      new SitesRouterError('A route for /sites/smith already exists'),
    );
  });

  it('rethrows any other database error', async () => {
    const boom = new Error('connection lost');
    mocks.prisma.object.create.mockRejectedValueOnce(boom);

    await expect(createSitesRoute('smith', 'smith.example.org', 'user-1')).rejects.toBe(boom);
  });

  it('rejects invalid input without writing', async () => {
    await expect(createSitesRoute('a b', 'https://x.org', 'user-1')).rejects.toBeInstanceOf(
      SitesRouterError,
    );
    expect(mocks.prisma.object.create).not.toHaveBeenCalled();
  });
});

describe('listSitesRoutes and getSitesRoute', () => {
  beforeEach(() => {
    mocks.prisma = fakePrisma({
      objects: [
        routeRow('zeta', { slug: 'zeta', domain: 'zeta.example.org' }),
        routeRow('alpha', { slug: 'alpha', domain: 'alpha.example.org' }),
        routeRow('broken', { slug: 'broken', domain: 'not a domain' }),
        { ...routeRow('draft', { slug: 'draft', domain: 'xy.example.org' }), type: 'forms-draft' },
      ],
    });
  });

  it('lists only sites-router rows with valid data, ordered by slug', async () => {
    expect(await listSitesRoutes()).toEqual([
      { slug: 'alpha', domain: 'alpha.example.org' },
      { slug: 'zeta', domain: 'zeta.example.org' },
    ]);
    expect(mocks.prisma.object.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { type: 'sites-router' } }),
    );
  });

  it('gets a route by slug, case-insensitively, with the type in the filter', async () => {
    expect(await getSitesRoute('ALPHA')).toEqual({ slug: 'alpha', domain: 'alpha.example.org' });
    expect(mocks.prisma.object.findUnique).toHaveBeenCalledWith({
      where: { id: 'sites-router:alpha', type: 'sites-router' },
    });
  });

  it('answers null for an unknown slug, invalid data, or an invalid slug', async () => {
    expect(await getSitesRoute('nope')).toBeNull();
    expect(await getSitesRoute('broken')).toBeNull();
    expect(await getSitesRoute('../x')).toBeNull();
    expect(mocks.prisma.object.findUnique).toHaveBeenCalledTimes(2);
  });
});

describe('updateSitesRoute', () => {
  beforeEach(() => {
    mocks.prisma = fakePrisma({
      objects: [
        routeRow('smith', { slug: 'smith', domain: 'smith.example.org' }),
        routeRow('jones', { slug: 'jones', domain: 'jones.example.org' }),
      ],
    });
  });

  it('changes the domain in place', async () => {
    await updateSitesRoute('smith', { slug: 'smith', domain: 'new.example.org' });

    const row = mocks.prisma.objects.get('sites-router:smith');
    expect(row.data).toEqual({ slug: 'smith', domain: 'new.example.org' });
    expect(row.occ).toBe(1);
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('renames with a delete and a create in one transaction, keeping who created it', async () => {
    const route = await updateSitesRoute('smith', {
      slug: 'Smith-Lab',
      domain: 'smith.example.org',
    });

    expect(route).toEqual({ slug: 'smith-lab', domain: 'smith.example.org' });
    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.$transaction.mock.calls[0][0]).toHaveLength(2);
    expect(mocks.prisma.objects.has('sites-router:smith')).toBe(false);
    expect(mocks.prisma.objects.get('sites-router:smith-lab')).toMatchObject({
      type: 'sites-router',
      created_by_id: 'user-1',
      date_created: '2026-01-01T00:00:00.000Z',
      data: { slug: 'smith-lab', domain: 'smith.example.org' },
    });
  });

  it('refuses a rename onto a slug that is taken', async () => {
    await expect(
      updateSitesRoute('smith', { slug: 'jones', domain: 'smith.example.org' }),
    ).rejects.toThrow('A route for /sites/jones already exists');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
    expect(mocks.prisma.objects.has('sites-router:smith')).toBe(true);
  });

  it('says the route no longer exists when it was deleted meanwhile (P2025)', async () => {
    mocks.prisma.object.findUnique.mockResolvedValueOnce(
      routeRow('gone', { slug: 'gone', domain: 'gone.example.org' }),
    );

    await expect(
      updateSitesRoute('gone', { slug: 'gone', domain: 'new.example.org' }),
    ).rejects.toThrow(new SitesRouterError('The route for /sites/gone no longer exists'));
  });

  it('says the slug is taken when a concurrent rename wins the race (P2002)', async () => {
    mocks.prisma.object.findUnique
      .mockImplementationOnce(async () => mocks.prisma.objects.get('sites-router:smith'))
      .mockResolvedValueOnce(null);

    await expect(
      updateSitesRoute('smith', { slug: 'jones', domain: 'smith.example.org' }),
    ).rejects.toThrow(new SitesRouterError('A route for /sites/jones already exists'));
  });

  it('says the route no longer exists when a rename finds it deleted meanwhile (P2025)', async () => {
    mocks.prisma.object.findUnique.mockResolvedValueOnce(
      routeRow('gone', { slug: 'gone', domain: 'gone.example.org' }),
    );

    await expect(
      updateSitesRoute('gone', { slug: 'new-slug', domain: 'gone.example.org' }),
    ).rejects.toThrow(new SitesRouterError('The route for /sites/gone no longer exists'));
  });

  it('says when the route does not exist', async () => {
    await expect(
      updateSitesRoute('nope', { slug: 'nope', domain: 'xy.example.org' }),
    ).rejects.toThrow('No route for /sites/nope');
  });
});

describe('deleteSitesRoute', () => {
  it('deletes only a sites-router row', async () => {
    mocks.prisma = fakePrisma({
      objects: [routeRow('smith', { slug: 'smith', domain: 'ab.org' })],
    });

    expect(await deleteSitesRoute('Smith')).toBe('smith');
    expect(mocks.prisma.object.deleteMany).toHaveBeenCalledWith({
      where: { id: 'sites-router:smith', type: 'sites-router' },
    });
    await expect(deleteSitesRoute('smith')).rejects.toThrow('No route for /sites/smith');
  });
});

describe('checkDomains', () => {
  it('reports the site each domain is attached to, in one query', async () => {
    const site = { id: 's1', name: 'smith', title: 'Smith Lab', private: true };
    mocks.prisma = fakePrisma({
      domains: [{ hostname: 'smith.example.org', default: true, site }],
    });

    expect(await checkDomains(['smith.example.org', 'none.example.org'])).toEqual({
      'smith.example.org': { attached: true, isDefault: true, site },
      'none.example.org': { attached: false },
    });
    expect(mocks.prisma.domain.findMany).toHaveBeenCalledTimes(1);
  });

  it('matches a hostname stored with uppercase letters', async () => {
    const site = { id: 's1', name: 'lab', title: 'Lab', private: false };
    mocks.prisma = fakePrisma({
      domains: [{ hostname: 'Lab.Example.org', default: false, site }],
    });

    expect(await checkDomains(['lab.example.org'])).toEqual({
      'lab.example.org': { attached: true, isDefault: false, site },
    });
    expect(mocks.prisma.domain.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { OR: [{ hostname: { equals: 'lab.example.org', mode: 'insensitive' } }] },
      }),
    );
  });

  it('does not query for no domains', async () => {
    expect(await checkDomains([])).toEqual({});
    expect(mocks.prisma.domain.findMany).not.toHaveBeenCalled();
  });
});
