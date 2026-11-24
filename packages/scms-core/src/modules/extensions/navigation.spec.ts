// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it } from 'vitest';
import type { ClientExtension, NavigationRegistration } from './types.js';
import type { MenuContents } from '../../components/navigation/types.js';
import { registerExtensionNavigation, registerExtensionsForNavigation } from './navigation.js';

/**
 * An extension navigation item can carry the scopes it needs (ALL-of), and a caller that
 * passes `canSee` drops each item the user may not see, then each section left empty. A caller that
 * passes nothing gets every item, as before.
 */
const MOUNT = 'app/sites/test-site';
const BASE = `/${MOUNT}`;

function menu(baseUrl: string): MenuContents {
  return [
    {
      sectionName: 'Open',
      menus: [
        { name: 'open', label: 'Open', url: `${baseUrl}/open` },
        { name: 'scoped', label: 'Scoped', url: `${baseUrl}/scoped`, scopes: ['ext:test:read'] },
      ],
    },
    {
      sectionName: 'Admin only',
      menus: [
        {
          name: 'admin',
          label: 'Admin',
          url: `${baseUrl}/admin`,
          scopes: ['ext:test:read', 'ext:test:admin'],
        },
      ],
    },
  ];
}

function testExtension(): ClientExtension {
  const registration: NavigationRegistration = {
    attachTo: MOUNT,
    replace: false,
    register: menu,
  };
  return {
    id: 'test-extension',
    name: 'Test extension',
    description: 'A made-up extension for this test',
    registerNavigation: () => [registration],
  } as unknown as ClientExtension;
}

const appConfig = {
  app: { extensions: { 'test-extension': { navigation: true } } },
} as unknown as AppConfig;

function names(contents: MenuContents) {
  return contents.map((section) => ({
    section: section.sectionName,
    items: section.menus.map((item) => item.name),
  }));
}

afterEach(() => registerExtensionsForNavigation([]));

describe('registerExtensionNavigation canSee', () => {
  it('an item whose scopes canSee refuses is dropped', async () => {
    registerExtensionsForNavigation([testExtension()]);
    const { menu: result } = await registerExtensionNavigation(appConfig, MOUNT, BASE, {
      canSee: (scopes) => scopes.every((scope) => scope === 'ext:test:read'),
    });
    expect(names(result)).toEqual([{ section: 'Open', items: ['open', 'scoped'] }]);
  });

  it('an item without scopes is kept', async () => {
    registerExtensionsForNavigation([testExtension()]);
    const { menu: result } = await registerExtensionNavigation(appConfig, MOUNT, BASE, {
      canSee: () => false,
    });
    expect(names(result)).toEqual([{ section: 'Open', items: ['open'] }]);
  });

  it('a section left empty is dropped', async () => {
    registerExtensionsForNavigation([testExtension()]);
    const { menu: result } = await registerExtensionNavigation(appConfig, MOUNT, BASE, {
      canSee: (scopes) => !scopes.includes('ext:test:admin'),
    });
    expect(result.map((section) => section.sectionName)).toEqual(['Open']);
  });

  it('canSee is asked with every scope an item names', async () => {
    registerExtensionsForNavigation([testExtension()]);
    const asked: string[][] = [];
    await registerExtensionNavigation(appConfig, MOUNT, BASE, {
      canSee: (scopes) => {
        asked.push(scopes);
        return true;
      },
    });
    expect(asked).toEqual([['ext:test:read'], ['ext:test:read', 'ext:test:admin']]);
  });

  it("without canSee nothing is filtered (today's behaviour)", async () => {
    registerExtensionsForNavigation([testExtension()]);
    const { menu: result, replace } = await registerExtensionNavigation(appConfig, MOUNT, BASE);
    expect(replace).toBe(false);
    expect(names(result)).toEqual([
      { section: 'Open', items: ['open', 'scoped'] },
      { section: 'Admin only', items: ['admin'] },
    ]);
  });
});
