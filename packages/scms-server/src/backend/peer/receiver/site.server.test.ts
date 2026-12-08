// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAppExtensions: vi.fn(),
  dbGetSite: vi.fn(),
  dbGetWorkflowForCollection: vi.fn(),
}));

vi.mock('../../../extensions/registry.server.js', () => ({
  getAppExtensions: mocks.getAppExtensions,
}));
vi.mock('../../loaders/sites/get.server.js', () => ({ dbGetSite: mocks.dbGetSite }));
vi.mock('../../../workflow/utils.server.js', () => ({
  dbGetWorkflowForCollection: mocks.dbGetWorkflowForCollection,
}));
vi.mock('../../context.site.server.js', () => ({ SiteContext: class {} }));

const { loadReceivingSite } = await import('./site.server.js');

const receivingExtension = {
  id: 'test-receiver',
  name: 'Test receiver',
  description: 'Receives partner submissions',
  registerNavigation: () => [],
  getPeerSites: () => [{ role: 'receiver', siteName: 'test-recv' }],
};

function ctxWith(extensions: Record<string, unknown>) {
  return { $config: { app: { extensions } } } as any;
}

const enabled = ctxWith({ 'test-receiver': {} });
const workflow = { name: 'TEST_WORKFLOW' };

describe('loadReceivingSite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAppExtensions.mockReturnValue([receivingExtension]);
    mocks.dbGetWorkflowForCollection.mockResolvedValue(workflow);
  });

  test('an enabled receiver whose site is installed gives the site and its workflow', async () => {
    mocks.dbGetSite.mockResolvedValue({
      name: 'test-recv',
      collections: [{ id: 'c-1', default: true }],
    });
    await expect(loadReceivingSite(enabled)).resolves.toEqual({ name: 'test-recv', workflow });
    expect(mocks.dbGetSite).toHaveBeenCalledWith('test-recv');
  });

  test('a declared site that is not installed is no receiving site', async () => {
    mocks.dbGetSite.mockResolvedValue(null);
    await expect(loadReceivingSite(enabled)).resolves.toBeNull();
    expect(mocks.dbGetWorkflowForCollection).not.toHaveBeenCalled();
  });

  test('a receiving extension that is not enabled declares no site', async () => {
    await expect(loadReceivingSite(ctxWith({}))).resolves.toBeNull();
    await expect(
      loadReceivingSite(ctxWith({ 'test-receiver': { enabled: false } })),
    ).resolves.toBeNull();
    expect(mocks.dbGetSite).not.toHaveBeenCalled();
  });
});
