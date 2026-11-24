// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';

vi.mock('@curvenote/scms-server', () => ({
  SlackEventType: {},
  sites: {},
  withValidFormData: vi.fn(),
}));
vi.mock('../../backend/messages.server.js', () => ({ createSiteRequestMessage: vi.fn() }));

const { minimalSiteConfig } = await import('./actionHelpers.server.js');

describe('minimalSiteConfig', () => {
  test('a new site has no Jupyter settings, so compute is off until an admin turns it on', () => {
    const { theme_config } = minimalSiteConfig('test-site', 'Test Site');

    expect(theme_config.jupyter).toBeUndefined();
    expect(theme_config.articles?.jupyter).toBeUndefined();
    expect(JSON.stringify(theme_config)).not.toContain('jupyter');
  });
});
