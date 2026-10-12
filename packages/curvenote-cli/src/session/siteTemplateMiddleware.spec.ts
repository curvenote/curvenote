import { describe, expect, test, vi } from 'vitest';
import { applyMiddleware, createStore } from 'redux';
import { config, selectors } from 'myst-cli';
import type { Logger } from 'myst-cli-utils';
import { rootReducer } from '../store/index.js';
import { DEFAULT_SITE_TEMPLATE_URL } from '../utils/siteTemplate.js';
import { createSiteTemplateMiddleware } from './siteTemplateMiddleware.js';

function setup(override?: () => string | undefined) {
  const warn = vi.fn();
  const store = createStore(
    rootReducer,
    applyMiddleware(
      createSiteTemplateMiddleware({
        getLogger: () => ({ warn }) as unknown as Logger,
        getOverride: override ?? (() => undefined),
      }),
    ),
  );
  const load = (template?: string) => {
    store.dispatch(config.actions.receiveSiteConfig({ path: '/site', title: 'Test', template }));
    return selectors.selectLocalSiteConfig(store.getState(), '/site')?.template;
  };
  return { warn, load, store };
}

describe('site template middleware', () => {
  test('replaces a template name with the default and warns once', () => {
    const { warn, load } = setup();
    expect(load('mw-book-theme')).toBe(DEFAULT_SITE_TEMPLATE_URL);
    expect(load('mw-book-theme')).toBe(DEFAULT_SITE_TEMPLATE_URL);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('Ignoring site.template "mw-book-theme"');
  });

  test('uses the default without a warning when there is no template', () => {
    const { warn, load } = setup();
    expect(load(undefined)).toBe(DEFAULT_SITE_TEMPLATE_URL);
    expect(warn).not.toHaveBeenCalled();
  });

  test('keeps a github zip', () => {
    const { warn, load } = setup();
    const url = 'https://github.com/org/mw-theme/archive/refs/tags/v1.0.0.zip';
    expect(load(url)).toBe(url);
    expect(warn).not.toHaveBeenCalled();
  });

  test('resolves the curvenote name without a warning', () => {
    const { warn, load } = setup();
    expect(load('curvenote')).toBe(DEFAULT_SITE_TEMPLATE_URL);
    expect(load('curvenote@v2.3.1')).toBe(
      'https://github.com/curvenote-themes/curvenote/archive/v2.3.1.zip',
    );
    expect(warn).not.toHaveBeenCalled();
  });

  test('converts a repository reference without a warning', () => {
    const { warn, load } = setup();
    expect(load('https://github.com/org/mw-theme@v1.0.0')).toBe(
      'https://github.com/org/mw-theme/archive/v1.0.0.zip',
    );
    expect(warn).not.toHaveBeenCalled();
  });

  test('replaces a disallowed host', () => {
    const { warn, load } = setup();
    expect(load('https://example.com/mw-theme.zip')).toBe(DEFAULT_SITE_TEMPLATE_URL);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('an override wins over the config file', () => {
    const override = 'https://github.com/org/mw-override/archive/refs/heads/main.zip';
    const { warn, load } = setup(() => override);
    expect(load('mw-ignored-name')).toBe(override);
    expect(warn).not.toHaveBeenCalled();
  });

  test('passes other actions through', () => {
    const { store } = setup();
    store.dispatch(config.actions.receiveCurrentSitePath({ path: '/elsewhere' }));
    expect(selectors.selectCurrentSitePath(store.getState())).toBe('/elsewhere');
  });
});
