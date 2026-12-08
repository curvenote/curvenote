// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from '@curvenote/scms-core';
import { fakePrisma, routeRow } from '../backend/sitesRouter/testing.js';

const mocks = vi.hoisted(() => ({ prisma: undefined as any }));
vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPrismaClient: async () => mocks.prisma,
}));

import { getExtensionAdminActionHandlers } from './actionHandlers.server.js';
import {
  SITES_ROUTER_CREATE_INTENT,
  SITES_ROUTER_DELETE_INTENT,
  SITES_ROUTER_LIST_INTENT,
  SITES_ROUTER_UPDATE_INTENT,
} from './sitesRouterAdmin.js';

const ctx = { user: { id: 'admin-1' } } as unknown as Context;
const publicSite = { id: 's1', name: 'smith', title: 'Smith Lab', private: false };
const privateSite = { id: 's2', name: 'jones', title: 'Jones Lab', private: true };

function run(intent: string, fields: Record<string, string> = {}) {
  const handler = getExtensionAdminActionHandlers().find((h) => h.name === intent);
  const formData = new FormData();
  formData.set('intent', intent);
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return handler!.handler(ctx, formData) as Promise<any>;
}

beforeEach(() => {
  mocks.prisma = fakePrisma({
    objects: [
      routeRow('smith', { slug: 'smith', domain: 'smith.example.org' }),
      routeRow('jones', { slug: 'jones', domain: 'jones.example.org' }),
      routeRow('nobody', { slug: 'nobody', domain: 'nobody.example.org' }),
    ],
    domains: [
      { hostname: 'smith.example.org', default: true, site: publicSite },
      { hostname: 'jones.example.org', default: false, site: privateSite },
    ],
  });
});

describe('sites router admin handlers', () => {
  it('registers an intent for list, create, update and delete', () => {
    const names = getExtensionAdminActionHandlers().map((h) => h.name);
    expect(names).toEqual(
      expect.arrayContaining([
        SITES_ROUTER_LIST_INTENT,
        SITES_ROUTER_CREATE_INTENT,
        SITES_ROUTER_UPDATE_INTENT,
        SITES_ROUTER_DELETE_INTENT,
      ]),
    );
  });

  it('lists each route with its domain status: attached, private, not attached', async () => {
    expect(await run(SITES_ROUTER_LIST_INTENT)).toEqual({
      success: true,
      routes: [
        {
          slug: 'jones',
          domain: 'jones.example.org',
          check: { attached: true, isDefault: false, site: privateSite },
        },
        { slug: 'nobody', domain: 'nobody.example.org', check: { attached: false } },
        {
          slug: 'smith',
          domain: 'smith.example.org',
          check: { attached: true, isDefault: true, site: publicSite },
        },
      ],
    });
    expect(mocks.prisma.domain.findMany).toHaveBeenCalledTimes(1);
  });

  it('creates a route as the acting user and answers its domain check', async () => {
    const result = await run(SITES_ROUTER_CREATE_INTENT, {
      slug: 'New-Lab',
      domain: 'Smith.Example.org',
    });

    expect(result).toEqual({
      success: true,
      route: {
        slug: 'new-lab',
        domain: 'smith.example.org',
        check: { attached: true, isDefault: true, site: publicSite },
      },
    });
    expect(mocks.prisma.objects.get('sites-router:new-lab').created_by_id).toBe('admin-1');
  });

  it('saves a route whose domain is on no site, and says so', async () => {
    const result = await run(SITES_ROUTER_CREATE_INTENT, { slug: 'xy', domain: 'xy.example.org' });

    expect(result.success).toBe(true);
    expect(result.route.check).toEqual({ attached: false });
  });

  it('answers an error for a duplicate slug', async () => {
    expect(
      await run(SITES_ROUTER_CREATE_INTENT, { slug: 'smith', domain: 'ab.example.org' }),
    ).toEqual({
      error: { type: 'general', message: 'A route for /sites/smith already exists' },
    });
  });

  it.each([
    [SITES_ROUTER_CREATE_INTENT, { slug: 'smith lab', domain: 'ab.example.org' }],
    [SITES_ROUTER_CREATE_INTENT, { slug: 'lab', domain: 'https://ab.example.org/path' }],
    [SITES_ROUTER_CREATE_INTENT, { domain: 'ab.example.org' }],
    [SITES_ROUTER_UPDATE_INTENT, { slug: 'smith', domain: 'ab.example.org' }],
    [SITES_ROUTER_DELETE_INTENT, {}],
  ])('answers an error for invalid %s input %j, without writing', async (intent, fields) => {
    const result = await run(intent, fields);

    expect(result.error).toMatchObject({ type: 'general', message: expect.any(String) });
    expect(mocks.prisma.object.create).not.toHaveBeenCalled();
    expect(mocks.prisma.object.update).not.toHaveBeenCalled();
    expect(mocks.prisma.object.deleteMany).not.toHaveBeenCalled();
  });

  it('updates the domain of a route', async () => {
    const result = await run(SITES_ROUTER_UPDATE_INTENT, {
      currentSlug: 'smith',
      slug: 'smith',
      domain: 'jones.example.org',
    });

    expect(result.route).toEqual({
      slug: 'smith',
      domain: 'jones.example.org',
      check: { attached: true, isDefault: false, site: privateSite },
    });
  });

  it('renames a route', async () => {
    const result = await run(SITES_ROUTER_UPDATE_INTENT, {
      currentSlug: 'smith',
      slug: 'smith-lab',
      domain: 'smith.example.org',
    });

    expect(result.route.slug).toBe('smith-lab');
    expect(mocks.prisma.objects.has('sites-router:smith')).toBe(false);
    expect(mocks.prisma.objects.has('sites-router:smith-lab')).toBe(true);
  });

  it('deletes a route, and answers an error for one that is gone', async () => {
    expect(await run(SITES_ROUTER_DELETE_INTENT, { slug: 'smith' })).toEqual({
      success: true,
      deleted: 'smith',
    });
    expect(await run(SITES_ROUTER_DELETE_INTENT, { slug: 'smith' })).toEqual({
      error: { type: 'general', message: 'No route for /sites/smith' },
    });
  });
});
