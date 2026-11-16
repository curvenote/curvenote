// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { ExtensionSiteSeed, ServerExtension } from '@curvenote/scms-core';
import type { SecureContext } from '@curvenote/scms-server';

const { dbCreateSite, findUnique, count } = vi.hoisted(() => ({
  dbCreateSite: vi.fn(),
  findUnique: vi.fn(),
  count: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: async () => ({ site: { findUnique }, submission: { count } }),
  sites: { dbCreateSite },
}));

vi.mock('@curvenote/scms-core/server', () => ({
  getEnabledExtensionConfigs: (config: { app: { extensions: Record<string, unknown> } }) =>
    config.app.extensions,
}));

const { installExtensionSite, loadExtensionSites } = await import('./extensionSites.server');

const seed: ExtensionSiteSeed = {
  name: 'test-site',
  title: 'Test Site',
  private: false,
  restricted: false,
  external: true,
  default_workflow: 'SIMPLE',
  kinds: [{ name: 'note', content: { title: 'Note' }, default: true, checks: [] }],
  collections: [
    {
      name: 'notes',
      slug: 'notes',
      workflow: 'SIMPLE',
      kinds: ['note'],
      content: { title: 'Notes', description: 'Some notes' },
      open: true,
      default: true,
    },
  ],
};

const withSeed = { id: 'test-ext', getSiteSeeds: () => [seed] } as unknown as ServerExtension;
const withoutSeed = { id: 'other-ext' } as unknown as ServerExtension;
const extensions = [withSeed, withoutSeed];

function ctxWith(...enabled: string[]) {
  const configs = Object.fromEntries(enabled.map((id) => [id, {}]));
  return { $config: { app: { extensions: configs } } } as unknown as SecureContext;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('loadExtensionSites', () => {
  test('reports a missing site as not installed', async () => {
    findUnique.mockResolvedValue(null);

    await expect(loadExtensionSites(ctxWith('test-ext'), extensions)).resolves.toEqual({
      'test-ext': [{ name: 'test-site', title: 'Test Site', installed: false }],
    });
  });

  test('reports an installed site with its details and submission counts', async () => {
    findUnique.mockResolvedValue({
      title: 'Test Site',
      private: false,
      restricted: false,
      default_workflow: 'SIMPLE',
      submissionKinds: [{ name: 'note', content: { title: 'Note' } }],
      collections: [{ name: 'notes', content: null }],
      _count: { submissions: 5 },
    });
    count.mockResolvedValue(2);

    const result = await loadExtensionSites(ctxWith('test-ext'), extensions);

    expect(result['test-ext']).toEqual([
      {
        name: 'test-site',
        title: 'Test Site',
        installed: true,
        private: false,
        restricted: false,
        defaultWorkflow: 'SIMPLE',
        kinds: ['Note'],
        collections: ['notes'],
        submissions: 5,
        submitted: 2,
      },
    ]);
  });

  test('leaves out extensions with no seed and extensions that are not enabled', async () => {
    await expect(loadExtensionSites(ctxWith('other-ext'), extensions)).resolves.toEqual({});
    expect(findUnique).not.toHaveBeenCalled();
  });
});

describe('installExtensionSite', () => {
  test('creates the site from a copy of its seed', async () => {
    dbCreateSite.mockImplementation(async (_ctx, siteData) => {
      siteData.collections[0].workflow = 'CHANGED';
      return { success: true };
    });

    const result = await installExtensionSite(ctxWith('test-ext'), extensions, 'test-site');

    expect(result).toEqual({ success: true });
    expect(dbCreateSite).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        siteConfig: expect.objectContaining({ name: 'test-site', restricted: false }),
      }),
    );
    expect(seed.collections[0].workflow).toBe('SIMPLE');
  });

  test('refuses a site whose extension is not enabled', async () => {
    const result = await installExtensionSite(ctxWith('other-ext'), extensions, 'test-site');

    expect(result).toMatchObject({ init: { status: 400 } });
    expect(dbCreateSite).not.toHaveBeenCalled();
  });

  test('returns a failure from site creation as a general error', async () => {
    dbCreateSite.mockResolvedValue({
      data: { error: { submit: 'Site already exists' } },
      init: { status: 400 },
    });

    const result = await installExtensionSite(ctxWith('test-ext'), extensions, 'test-site');

    expect(result).toMatchObject({
      data: { error: { type: 'general', message: 'Site already exists' } },
      init: { status: 400 },
    });
  });
});
