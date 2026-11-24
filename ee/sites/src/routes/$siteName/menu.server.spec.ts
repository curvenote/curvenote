/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, test, vi, beforeEach } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';
import { registerExtensionNavigation, scopes } from '@curvenote/scms-core';
import type { SiteContextWithUser } from '@curvenote/scms-server';
import { userHasScope, userHasScopes, userHasSiteScope } from '@curvenote/scms-server';

vi.mock('@curvenote/scms-server', () => ({
  userHasSiteScope: vi.fn(),
  userHasScope: vi.fn(),
  userHasScopes: vi.fn(),
}));

vi.mock('@curvenote/scms-core', async (importOriginal) => ({
  ...(await importOriginal<typeof ScmsCore>()),
  registerExtensionNavigation: vi.fn(async () => ({ replace: false, menu: [] })),
}));

import { administrationMenus, buildMenu } from './menu.server.js';

describe('administrationMenus', () => {
  test('includes DOI Registration for site admins only, after Submission Forms', () => {
    const menus = administrationMenus('/app/sites/science');
    const names = menus.map((item) => item.name);

    expect(menus.find((item) => item.name === 'admin.doi')).toEqual({
      name: 'admin.doi',
      label: 'DOI Registration',
      url: '/app/sites/science/doi',
      scope: scopes.site.doi.configure,
      appScope: scopes.app.sites.doi.feature,
      hiddenOnPrivateSites: true,
    });
    expect(names.indexOf('admin.doi')).toBe(names.indexOf('admin.forms') + 1);
  });

  // The Advanced page lets every site admin in (site:update), so its menu
  // item asks for site:update, not system:admin
  test('includes Advanced gated on site:update, the scope its route asks for', () => {
    const advanced = administrationMenus('/app/sites/science').find(
      (item) => item.name === 'admin.advanced',
    );
    expect(advanced).toEqual({
      name: 'admin.advanced',
      label: 'Advanced',
      url: '/app/sites/science/advanced',
      scope: scopes.site.update,
    });
  });

  test('puts Advanced last', () => {
    const names = administrationMenus('/app/sites/science').map((item) => item.name);

    expect(names[names.length - 1]).toBe('admin.advanced');
  });

  test('includes Tags gated on site:tags:list, next to kinds and collections', () => {
    const menus = administrationMenus('/app/sites/science');
    const names = menus.map((item) => item.name);

    expect(menus.find((item) => item.name === 'admin.tags')).toEqual({
      name: 'admin.tags',
      label: 'Tags',
      url: '/app/sites/science/tags',
      scope: scopes.site.tags.list,
    });
    expect(names.indexOf('admin.kinds')).toBeLessThan(names.indexOf('admin.tags'));
    expect(names.indexOf('admin.collections')).toBeLessThan(names.indexOf('admin.tags'));
  });
});

describe('buildMenu', () => {
  const ctx = {
    site: { id: 'site-a', name: 'science' },
    user: { id: 'user-1' },
    $config: {},
  } as unknown as SiteContextWithUser;

  beforeEach(() => {
    vi.clearAllMocks();
    // Every other item on the menu is gated on a site scope the user is given by default.
    vi.mocked(userHasSiteScope).mockReturnValue(true);
  });

  test('hides DOI Registration when the user lacks the app:sites:doi:feature scope', async () => {
    vi.mocked(userHasScope).mockReturnValue(false);
    const menuContents = await buildMenu(ctx);
    const names = menuContents.flatMap((section) => section.menus.map((menu) => menu.name));

    expect(names).not.toContain('admin.doi');
    expect(names).toContain('admin.forms');
    expect(vi.mocked(userHasScope).mock.calls[0]).toEqual([ctx.user, scopes.app.sites.doi.feature]);
  });

  test('shows DOI Registration when the user has both site:doi:configure and app:sites:doi:feature', async () => {
    vi.mocked(userHasScope).mockReturnValue(true);
    const menuContents = await buildMenu(ctx);
    const names = menuContents.flatMap((section) => section.menus.map((menu) => menu.name));

    expect(names).toContain('admin.doi');
  });

  test('hides DOI Registration on a private Site, even with every scope', async () => {
    vi.mocked(userHasScope).mockReturnValue(true);
    const privateCtx = { ...ctx, site: { ...ctx.site, private: true } } as SiteContextWithUser;
    const menuContents = await buildMenu(privateCtx);
    const names = menuContents.flatMap((section) => section.menus.map((menu) => menu.name));

    expect(names).not.toContain('admin.doi');
    expect(names).toContain('admin.forms');
  });

  test('shows Compute whether or not the site has Compute switched on', async () => {
    vi.mocked(userHasScope).mockReturnValue(true);
    const names = async (site: object) =>
      (await buildMenu({ ...ctx, site: { ...ctx.site, ...site } } as SiteContextWithUser)).flatMap(
        (section) => section.menus.map((menu) => menu.name),
      );

    expect(await names({ data: null })).toContain('admin.compute');
    expect(await names({ data: { computeEnabled: false } })).toContain('admin.compute');
    expect(await names({ data: { computeEnabled: true } })).toContain('admin.compute');
  });

  test('gates Compute on site:compute:read', () => {
    expect(
      administrationMenus('/app/sites/science').find((item) => item.name === 'admin.compute'),
    ).toMatchObject({ url: '/app/sites/science/compute', scope: scopes.site.compute.read });
  });

  test('does not require app:sites:doi:feature for items without an appScope', async () => {
    vi.mocked(userHasScope).mockReturnValue(false);
    const menuContents = await buildMenu(ctx);
    const names = menuContents.flatMap((section) => section.menus.map((menu) => menu.name));

    expect(names).toContain('admin.forms');
    expect(names).toContain('admin.users');
  });

  test('asks extension navigation to drop an item unless the user holds all its scopes on the site', async () => {
    vi.mocked(userHasScope).mockReturnValue(true);
    await buildMenu(ctx);

    const call = vi.mocked(registerExtensionNavigation).mock.calls[0];
    expect(call.slice(0, 3)).toEqual([ctx.$config, 'app/sites/science', '/app/sites/science']);
    const canSee = call[3]?.canSee;
    expect(canSee).toBeTypeOf('function');

    vi.mocked(userHasScopes).mockReturnValue(false);
    expect(canSee!(['ext:test-site:read'])).toBe(false);
    vi.mocked(userHasScopes).mockReturnValue(true);
    expect(canSee!(['ext:test-site:read'])).toBe(true);
    expect(vi.mocked(userHasScopes)).toHaveBeenCalledWith(
      ctx.user,
      ['ext:test-site:read'],
      'science',
    );
  });
});
