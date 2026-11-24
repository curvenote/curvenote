// eslint-disable-next-line import/no-extraneous-dependencies
import { vi, describe, test, expect } from 'vitest';
import { buildClientNavigation, resolveAccessibleDefaultRoute } from './utils.server.js';
import type { Context } from './backend/context.server.js';
import { ADMIN_SYSTEM_SCOPES } from './backend/adminScopes.js';
import { setAuthzEnforceForTests } from './backend/authz/shadow.server.js';

vi.mock('./backend/loaders', async () => {
  return {
    sites: {
      list: async () => {
        return {
          items: [
            {
              name: 'agu',
              logo: 'https://cdn.curvenote.com/static/site/agu/logo.png',
              logo_dark: 'https://cdn.curvenote.com/static/site/agu/logo_dark.png',
              title: 'AGU Notebooks Now',
            },
            {
              name: 'scipy',
              logo: 'https://cdn.curvenote.com/static/site/scipy/scipy-logo.png',
              logo_dark: 'https://cdn.curvenote.com/static/site/scipy/scipy-logo-lightblue.png',
              title: 'SciPy Proceedings',
            },
          ],
        };
      },
    },
  };
});

const MockEmptyContext = { scopes: [] as string[], user: { system_role: 'USER' } } as Context;

describe('root', () => {
  describe('buildClientNavigation', () => {
    test('should return empty array when no navigation is provided', async () => {
      expect(await buildClientNavigation(MockEmptyContext)).toEqual({
        items: [],
      });
    });
    test('should return empty array when navigation is empty', async () => {
      expect(await buildClientNavigation(MockEmptyContext)).toEqual({
        items: [],
      });
    });
    test('should return empty array when no user is defined', async () => {
      expect(await buildClientNavigation({ scopes: [] as string[] } as Context)).toEqual({
        items: [],
      });
    });
    test('should allow pass through of simple options', async () => {
      expect(
        await buildClientNavigation(MockEmptyContext, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            { name: 'about', label: 'About', icon: 'info', path: '/about' },
          ],
        }),
      ).toEqual({
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          { name: 'about', label: 'About', icon: 'info', path: '/about' },
        ],
      });
    });

    test('should preserve beta property when present', async () => {
      expect(
        await buildClientNavigation(MockEmptyContext, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'beta-feature',
              label: 'Beta Feature',
              icon: 'flask',
              path: '/beta',
              beta: true,
            },
          ],
        }),
      ).toEqual({
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          { name: 'beta-feature', label: 'Beta Feature', icon: 'flask', path: '/beta', beta: true },
        ],
      });
    });

    test('should filter out System Admin navigation items when user dos not have ADMIN system_role', async () => {
      const contextWithoutAdmin = {
        scopes: [''],
        user: { system_role: 'USER', roles: [{ role: { scopes: ['work:create'] } }] },
      } as Context;

      expect(
        await buildClientNavigation(contextWithoutAdmin, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'admin',
              label: 'Admin',
              icon: 'settings',
              path: '/admin',
              scopes: ['system:admin'],
            },
          ],
        }),
      ).toEqual({ items: [{ name: 'home', label: 'Home', icon: 'home', path: '/' }] });
    });

    test('should include System Admin navigation items when user has ADMIN system_role', async () => {
      const contextWithAdmin = {
        scopes: [''],
        user: {
          system_role: 'ADMIN',
          roles: [{ role: { scopes: ['work:create'] } }],
        },
      } as Context;

      expect(
        await buildClientNavigation(contextWithAdmin, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'admin',
              label: 'Admin',
              icon: 'settings',
              path: '/admin',
              scopes: ['system:admin'],
            },
          ],
        }),
      ).toEqual({
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          {
            name: 'admin',
            label: 'Admin',
            icon: 'settings',
            path: '/admin',
            scopes: ['system:admin'],
          },
        ],
      });
    });

    // ADMIN's scopes are an explicit list. The navigation config keeps System on
    // system:admin; every other item is reached by a scope in the list itself.
    test('an explicit admin sees every nav item it holds, and System only through system:admin', async () => {
      const items = [
        {
          name: 'works',
          label: 'Works',
          icon: 'works',
          path: 'works',
          scopes: ['app:works:feature'],
        },
        {
          name: 'sites',
          label: 'Sites',
          icon: 'sites',
          path: 'sites',
          scopes: ['app:sites:feature'],
        },
        {
          name: 'platform',
          label: 'Platform',
          icon: 'platform',
          path: 'platform',
          scopes: ['app:platform:admin'],
        },
        { name: 'system', label: 'System', icon: 'zap', path: 'system', scopes: ['system:admin'] },
      ];
      const ctxFor = (systemScopes: string[]) =>
        ({
          scopes: [''],
          user: { system_role: 'ADMIN', system_scopes: systemScopes, roles: [], site_roles: [] },
        }) as unknown as Context;

      expect(await buildClientNavigation(ctxFor([...ADMIN_SYSTEM_SCOPES]), { items })).toEqual({
        items,
      });
      // without system:admin there is no bypass: the list alone reaches every item but System
      const noBypass = ADMIN_SYSTEM_SCOPES.filter((scope) => scope !== 'system:admin');
      expect(await buildClientNavigation(ctxFor(noBypass), { items })).toEqual({
        items: items.filter((item) => item.name !== 'system'),
      });
    });

    // With general: scopes there is no bypass; an admin holding app:settings:* and
    // the rest of the list sees the items, and an admin without one loses exactly that item
    test('with general: scopes an admin holding app:settings:* sees the items without the bypass', async () => {
      const items = [
        {
          name: 'settings',
          label: 'Settings',
          icon: 's',
          path: 'settings',
          scopes: ['app:settings:feature'],
        },
        { name: 'works', label: 'Works', icon: 'w', path: 'works', scopes: ['app:works:feature'] },
        { name: 'system', label: 'System', icon: 'zap', path: 'system', scopes: ['system:admin'] },
      ];
      const ctxFor = (systemScopes: string[]) =>
        ({
          scopes: [''],
          user: { system_role: 'ADMIN', system_scopes: systemScopes, roles: [], site_roles: [] },
        }) as unknown as Context;
      setAuthzEnforceForTests({ general: 'scopes' });
      try {
        expect(await buildClientNavigation(ctxFor([...ADMIN_SYSTEM_SCOPES]), { items })).toEqual({
          items,
        });
        const withoutSettings = ADMIN_SYSTEM_SCOPES.filter((s) => s !== 'app:settings:feature');
        expect(await buildClientNavigation(ctxFor(withoutSettings), { items })).toEqual({
          items: items.filter((item) => item.name !== 'settings'),
        });
        expect(await buildClientNavigation(ctxFor(['system:admin']), { items })).toEqual({
          items: items.filter((item) => item.name === 'system'),
        });
      } finally {
        setAuthzEnforceForTests(null);
      }
    });

    test('should include navigation items when user has a scope via a role', async () => {
      const contextWithAdmin = {
        scopes: [''],
        user: {
          system_role: 'USER',
          roles: [{ role: { scopes: ['app:platform:admin'] } }],
        },
      } as Context;

      expect(
        await buildClientNavigation(contextWithAdmin, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'platform',
              label: 'Platform Admin',
              icon: 'settings',
              path: '/platform',
              scopes: ['app:platform:admin'],
            },
          ],
        }),
      ).toEqual({
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          {
            name: 'platform',
            label: 'Platform Admin',
            icon: 'settings',
            path: '/platform',
            scopes: ['app:platform:admin'],
          },
        ],
      });
    });

    test('should filter out navigation items when user does not have the required scope', async () => {
      const contextWithAdmin = {
        scopes: [''],
        user: {
          system_role: 'USER',
          roles: [{ role: { scopes: ['some:other:scope'] } }],
        },
      } as Context;

      expect(
        await buildClientNavigation(contextWithAdmin, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'platform',
              label: 'Platform Admin',
              icon: 'settings',
              path: '/platform',
              scopes: ['app:platform:admin'],
            },
          ],
        }),
      ).toEqual({
        items: [{ name: 'home', label: 'Home', icon: 'home', path: '/' }],
      });
    });

    test('should filter out site navigation items when user lacks required site-specific scopes', async () => {
      const contextWithSiteAccess = {
        scopes: [''],
        user: {
          system_role: 'USER',
          site_roles: [] as any[],
          roles: [{ role: { scopes: ['some:other:scope'] } }],
        },
      } as Context;

      expect(
        await buildClientNavigation(contextWithSiteAccess, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'external-site-admin',
              label: 'External Site Admin',
              icon: 'settings',
              path: '/external-admin',
              scopes: ['site:admin:external-site'],
            },
          ],
        }),
      ).toEqual({ items: [{ name: 'home', label: 'Home', icon: 'home', path: '/' }] });
    });

    test('should include navigation items when user has required site-specific scopes', async () => {
      const contextWithSiteAccess = {
        scopes: [''],
        user: {
          system_role: 'USER',
          site_roles: [{ site: { name: 'external-site' }, role: 'ADMIN' }],
          roles: [{ role: { scopes: ['some:other:scope'] } }],
        },
      } as Context;

      expect(
        await buildClientNavigation(contextWithSiteAccess, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'external-site-admin',
              label: 'External Site Admin',
              icon: 'settings',
              path: '/external-admin',
              scopes: ['site:read:external-site'],
            },
          ],
        }),
      ).toEqual({
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          {
            name: 'external-site-admin',
            label: 'External Site Admin',
            icon: 'settings',
            path: '/external-admin',
            scopes: ['site:read:external-site'],
          },
        ],
      });
    });

    test('should require ALL specified scopes to be present', async () => {
      const contextWithPartialScopes = {
        scopes: [''],
        user: {
          system_role: 'USER',
          roles: [{ role: { scopes: ['app:scope:a'] } }],
        },
      } as Context;

      expect(
        await buildClientNavigation(contextWithPartialScopes, {
          items: [
            {
              name: 'super-admin',
              label: 'Super Admin',
              icon: 'crown',
              path: '/super',
              scopes: ['app:scope:a', 'app:scope:b'],
            },
          ],
        }),
      ).toEqual({ items: [] });
    });

    test('should filter navigation item when user is missing one of multiple required scopes', async () => {
      const contextMissingOneScope = {
        scopes: [''],
        user: {
          system_role: 'USER',
          site_roles: [{ site: { name: 'abc' }, role: 'ADMIN' }],
          roles: [{ role: { scopes: ['app:scope:a'] } }],
        },
      } as Context;

      expect(
        await buildClientNavigation(contextMissingOneScope, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'multi-site-admin',
              label: 'Multi Site Admin',
              icon: 'crown',
              path: '/multi-admin',
              scopes: ['site:read:abc', 'app:scope:b'], // Requires BOTH scopes
            },
            {
              name: 'abc-only',
              label: 'ABC Only',
              icon: 'settings',
              path: '/abc',
              scopes: ['site:read:abc'], // Only requires ABC
            },
          ],
        }),
      ).toEqual({
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          {
            name: 'abc-only',
            label: 'ABC Only',
            icon: 'settings',
            path: '/abc',
            scopes: ['site:read:abc'],
          },
        ],
      });
    });

    test('should allow system admin to see all navigation items regardless of site-specific scopes', async () => {
      const systemAdminContext = {
        scopes: ['system:admin', 'work:create'], // Has system admin but NO site-specific scopes
        user: { system_role: 'ADMIN' }, // Mock user with admin role for userHasScopes check
      } as Context;

      expect(
        await buildClientNavigation(systemAdminContext, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'abc-only',
              label: 'ABC Only',
              icon: 'lock',
              path: '/abc',
              scopes: ['site:admin:abc'],
            },
            {
              name: 'scipy-only',
              label: 'SciPy Only',
              icon: 'lock',
              path: '/scipy',
              scopes: ['site:submissions:update:scipy'],
            },
            {
              name: 'super-exclusive',
              label: 'Super Exclusive',
              icon: 'crown',
              path: '/exclusive',
              scopes: ['site:admin:abc', 'site:admin:scipy'],
            },
          ],
        }),
      ).toEqual({
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          {
            name: 'abc-only',
            label: 'ABC Only',
            icon: 'lock',
            path: '/abc',
            scopes: ['site:admin:abc'],
          },
          {
            name: 'scipy-only',
            label: 'SciPy Only',
            icon: 'lock',
            path: '/scipy',
            scopes: ['site:submissions:update:scipy'],
          },
          {
            name: 'super-exclusive',
            label: 'Super Exclusive',
            icon: 'crown',
            path: '/exclusive',
            scopes: ['site:admin:abc', 'site:admin:scipy'],
          },
        ],
      });
    });

    test('should NOT show site-specific navigation to regular users without system admin override', async () => {
      const regularUserContext = {
        scopes: ['work:create', 'site:read:abc'], // Has some scopes but NOT site admin or system admin
        user: { system_role: 'USER' }, // Mock user with regular role
      } as Context;

      expect(
        await buildClientNavigation(regularUserContext, {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/' },
            {
              name: 'abc-admin',
              label: 'ABC Admin',
              icon: 'lock',
              path: '/abc-admin',
              scopes: ['site:admin:abc'],
            },
            {
              name: 'system-admin',
              label: 'System Admin',
              icon: 'system',
              path: '/system',
              scopes: ['system:admin'],
            },
          ],
        }),
      ).toEqual({ items: [{ name: 'home', label: 'Home', icon: 'home', path: '/' }] });
    });

    test('should preserve defaultRoute when processing navigation items', async () => {
      const result = await buildClientNavigation(MockEmptyContext, {
        defaultRoute: 'dashboard',
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          { name: 'about', label: 'About', icon: 'info', path: '/about' },
        ],
      });

      // Note: buildClientNavigation doesn't return defaultRoute, it's handled separately
      // But we verify the structure is correct and items are processed
      expect(result.items).toEqual([
        { name: 'home', label: 'Home', icon: 'home', path: '/' },
        { name: 'about', label: 'About', icon: 'info', path: '/about' },
      ]);
      expect(result.helpItem).toBeUndefined();
    });

    test('should preserve helpItem structure when processing navigation items', async () => {
      const result = await buildClientNavigation(MockEmptyContext, {
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          {
            name: 'admin',
            label: 'Admin',
            icon: 'settings',
            path: '/admin',
            scopes: ['system:admin'],
          },
        ],
        helpItem: {
          enabled: true,
          icon: 'help-circle',
          properties: {
            label: 'Get Help',
            prompt: 'How can we help?',
          },
        },
      });

      // buildClientNavigation returns helpItem as undefined (processed separately in root.tsx)
      // But we verify items are correctly processed and structure is maintained
      expect(result.items).toEqual([{ name: 'home', label: 'Home', icon: 'home', path: '/' }]);
      expect(result.helpItem).toBeUndefined();
    });

    test('should preserve both defaultRoute and helpItem when filtering items by scopes', async () => {
      const contextWithAdmin = {
        scopes: [''],
        user: {
          system_role: 'ADMIN',
          roles: [{ role: { scopes: ['work:create'] } }],
        },
      } as Context;

      const result = await buildClientNavigation(contextWithAdmin, {
        defaultRoute: 'dashboard',
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/' },
          {
            name: 'admin',
            label: 'Admin',
            icon: 'settings',
            path: '/admin',
            scopes: ['system:admin'],
          },
        ],
        helpItem: {
          enabled: true,
          icon: 'help-circle',
          properties: {
            label: 'Report a Problem',
          },
        },
      });

      // Verify items are correctly filtered (admin item should be included due to system_role: 'ADMIN')
      expect(result.items).toEqual([
        { name: 'home', label: 'Home', icon: 'home', path: '/' },
        {
          name: 'admin',
          label: 'Admin',
          icon: 'settings',
          path: '/admin',
          scopes: ['system:admin'],
        },
      ]);
      // helpItem is processed separately in root.tsx, so it's undefined here
      expect(result.helpItem).toBeUndefined();
    });

    test('should preserve defaultRoute when no items match scope filters', async () => {
      const contextWithoutScopes = {
        scopes: [''],
        user: {
          system_role: 'USER',
          roles: [{ role: { scopes: [] } }],
        },
      } as any;

      const result = await buildClientNavigation(contextWithoutScopes, {
        defaultRoute: 'settings',
        items: [
          {
            name: 'admin',
            label: 'Admin',
            icon: 'settings',
            path: '/admin',
            scopes: ['system:admin'],
          },
        ],
      });

      // All items filtered out, but structure should still be correct
      expect(result.items).toEqual([]);
      expect(result.helpItem).toBeUndefined();
    });

    describe('items tied to an extension', () => {
      const extensionItem = {
        name: 'test-extension',
        label: 'Inbox',
        icon: 'inbox',
        path: 'test-extension',
        extension: 'test-extension',
      };
      const contextWithExtensions = (extensions: Record<string, unknown>) =>
        ({ ...MockEmptyContext, $config: { app: { extensions } } }) as unknown as Context;

      test('keeps the item while its extension is enabled', async () => {
        const ctx = contextWithExtensions({ 'test-extension': { routes: true } });
        const result = await buildClientNavigation(ctx, { items: [extensionItem] });
        expect(result.items.map((item) => item.name)).toEqual(['test-extension']);
      });

      test('drops the item when its extension has enabled set to false', async () => {
        const ctx = contextWithExtensions({ 'test-extension': { enabled: false, routes: true } });
        const result = await buildClientNavigation(ctx, { items: [extensionItem] });
        expect(result.items).toEqual([]);
      });

      test('drops the item when its extension is not configured', async () => {
        const result = await buildClientNavigation(contextWithExtensions({}), {
          items: [extensionItem],
        });
        expect(result.items).toEqual([]);
      });
    });
  });

  describe('resolveAccessibleDefaultRoute', () => {
    const userCtx = (scopes: string[]) =>
      ({
        scopes: [''],
        user: { system_role: 'ANON', roles: [{ role: { scopes } }] },
      }) as Context;

    test('returns null when navConfig is undefined', () => {
      expect(resolveAccessibleDefaultRoute(userCtx(['work:create']))).toBeNull();
    });

    test('returns null when ctx has no user', () => {
      const ctx = { scopes: [] as string[] } as Context;
      expect(
        resolveAccessibleDefaultRoute(ctx, {
          items: [{ name: 'home', label: 'Home', icon: 'home', path: '/' }],
        }),
      ).toBeNull();
    });

    test('returns null when items array is empty', () => {
      expect(resolveAccessibleDefaultRoute(userCtx([]), { items: [] })).toBeNull();
    });

    test('returns null when no item is accessible to the user', () => {
      expect(
        resolveAccessibleDefaultRoute(userCtx([]), {
          items: [
            {
              name: 'admin',
              label: 'Admin',
              icon: 'settings',
              path: '/admin',
              scopes: ['system:admin'],
            },
            {
              name: 'platform',
              label: 'Platform',
              icon: 'settings',
              path: '/platform',
              scopes: ['app:platform:admin'],
            },
          ],
        }),
      ).toBeNull();
    });

    test('returns the configured defaultRoute path when matched by item name', () => {
      expect(
        resolveAccessibleDefaultRoute(userCtx(['app:dashboard:read']), {
          defaultRoute: 'dashboard',
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/home' },
            {
              name: 'dashboard',
              label: 'Dashboard',
              icon: 'chart',
              path: '/dashboard',
              scopes: ['app:dashboard:read'],
            },
          ],
        }),
      ).toBe('dashboard');
    });

    test('returns the configured defaultRoute path when matched by item path (legacy)', () => {
      expect(
        resolveAccessibleDefaultRoute(userCtx(['app:dashboard:read']), {
          defaultRoute: '/dashboard',
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/home' },
            {
              name: 'dashboard-page',
              label: 'Dashboard',
              icon: 'chart',
              path: '/dashboard',
              scopes: ['app:dashboard:read'],
            },
          ],
        }),
      ).toBe('dashboard');
    });

    test('falls back to the first accessible item when defaultRoute matches nothing', () => {
      const result = resolveAccessibleDefaultRoute(userCtx([]), {
        defaultRoute: 'does-not-exist',
        items: [
          { name: 'home', label: 'Home', icon: 'home', path: '/home' },
          { name: 'about', label: 'About', icon: 'info', path: '/about' },
        ],
      });
      expect(result).toBe('home');
    });

    test('falls back to first accessible item when the configured defaultRoute is gated away', () => {
      expect(
        resolveAccessibleDefaultRoute(userCtx(['app:settings:read']), {
          defaultRoute: 'dashboard',
          items: [
            {
              name: 'dashboard',
              label: 'Dashboard',
              icon: 'chart',
              path: '/dashboard',
              scopes: ['app:dashboard:read'],
            },
            {
              name: 'settings',
              label: 'Settings',
              icon: 'settings',
              path: '/settings',
              scopes: ['app:settings:read'],
            },
          ],
        }),
      ).toBe('settings');
    });

    test('returns the first accessible item when no defaultRoute is configured', () => {
      expect(
        resolveAccessibleDefaultRoute(userCtx(['app:settings:read']), {
          items: [
            {
              name: 'dashboard',
              label: 'Dashboard',
              icon: 'chart',
              path: '/dashboard',
              scopes: ['app:dashboard:read'],
            },
            {
              name: 'settings',
              label: 'Settings',
              icon: 'settings',
              path: '/settings',
              scopes: ['app:settings:read'],
            },
          ],
        }),
      ).toBe('settings');
    });

    test('treats items with no scopes as accessible', () => {
      expect(
        resolveAccessibleDefaultRoute(userCtx([]), {
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/home' },
            {
              name: 'admin',
              label: 'Admin',
              icon: 'settings',
              path: '/admin',
              scopes: ['system:admin'],
            },
          ],
        }),
      ).toBe('home');
    });

    test('treats items with an empty scopes array as accessible', () => {
      expect(
        resolveAccessibleDefaultRoute(userCtx([]), {
          items: [{ name: 'home', label: 'Home', icon: 'home', path: '/home', scopes: [] }],
        }),
      ).toBe('home');
    });

    test('honors defaultRoute for system admins even when nav item has scopes', () => {
      const adminCtx = {
        scopes: ['system:admin'],
        user: { system_role: 'ADMIN' },
      } as Context;
      expect(
        resolveAccessibleDefaultRoute(adminCtx, {
          defaultRoute: 'dashboard',
          items: [
            { name: 'home', label: 'Home', icon: 'home', path: '/home' },
            {
              name: 'dashboard',
              label: 'Dashboard',
              icon: 'chart',
              path: '/dashboard',
              scopes: ['app:dashboard:read'],
            },
          ],
        }),
      ).toBe('dashboard');
    });

    test('strips leading and trailing slashes from returned paths so `/app/<path>` is well-formed', () => {
      expect(
        resolveAccessibleDefaultRoute(userCtx([]), {
          items: [{ name: 'home', label: 'Home', icon: 'home', path: '/home/' }],
        }),
      ).toBe('home');
    });

    test('returns paths without a leading slash when configs omit it (sample-config style)', () => {
      expect(
        resolveAccessibleDefaultRoute(userCtx([]), {
          defaultRoute: 'works',
          items: [
            { name: 'works', label: 'Works', icon: 'files', path: 'works' },
            { name: 'settings', label: 'Settings', icon: 'settings', path: 'settings' },
          ],
        }),
      ).toBe('works');
    });

    test('skips an item whose extension has enabled set to false', () => {
      const ctx = {
        ...userCtx([]),
        $config: { app: { extensions: { 'test-extension': { enabled: false } } } },
      } as unknown as Context;
      expect(
        resolveAccessibleDefaultRoute(ctx, {
          defaultRoute: 'test-extension',
          items: [
            {
              name: 'test-extension',
              label: 'Inbox',
              icon: 'inbox',
              path: 'test-extension',
              extension: 'test-extension',
            },
            { name: 'works', label: 'Works', icon: 'files', path: 'works' },
          ],
        }),
      ).toBe('works');
    });
  });
});
