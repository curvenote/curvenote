// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';

const { dbCreateSite } = vi.hoisted(() => ({ dbCreateSite: vi.fn() }));

vi.mock('@curvenote/scms-server', () => ({
  withAppSystemContext: async () => ({}),
  sites: { dbCreateSite },
}));

const { action } = await import('./route.system.add-site');

function addSite(isPrivate: boolean) {
  const body = new FormData();
  if (isPrivate) body.set('is_private', 'on');
  body.set('hostname', 'test-site.example.com');
  body.set(
    'new_site',
    JSON.stringify({
      name: 'test-site',
      default_workflow: 'SIMPLE',
      kinds: [{ name: 'note', default: true, checks: [] }],
      collections: [{ name: 'notes', workflow: 'SIMPLE', kinds: ['note'], default: true }],
    }),
  );
  const request = new Request('http://localhost/app/system/add-site', { method: 'POST', body });
  return action({ request } as Parameters<typeof action>[0]);
}

describe('add site action', () => {
  beforeEach(() => {
    dbCreateSite.mockReset();
    dbCreateSite.mockResolvedValue({ success: true });
  });

  test('gives a private site the PRIVATE workflow', async () => {
    await addSite(true);

    const { siteConfig, collections } = dbCreateSite.mock.calls[0][1];
    expect(siteConfig.default_workflow).toBe('PRIVATE');
    expect(collections[0].workflow).toBe('PRIVATE');
  });

  test('leaves the workflows of a public site alone', async () => {
    await addSite(false);

    const { siteConfig, collections } = dbCreateSite.mock.calls[0][1];
    expect(siteConfig.default_workflow).toBe('SIMPLE');
    expect(collections[0].workflow).toBe('SIMPLE');
  });
});
