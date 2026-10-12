import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { applyMiddleware, createStore } from 'redux';
import { config, selectors } from 'myst-cli';
import type { Logger } from 'myst-cli-utils';
import { rootReducer } from '../store/index.js';
import type { ISession } from '../session/types.js';
import { createSiteTemplateMiddleware } from '../session/siteTemplateMiddleware.js';
import { DEFAULT_SITE_TEMPLATE_URL } from '../utils/siteTemplate.js';
import { applyTemplateFlag } from './templateFlag.js';

const FILE_TEMPLATE = 'https://github.com/org/flag-file/archive/refs/heads/main.zip';

const themeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'template-flag-'));
fs.writeFileSync(path.join(themeDir, 'template.yml'), 'title: test\n');

afterAll(() => {
  fs.rmSync(themeDir, { recursive: true, force: true });
});

function setup() {
  const warn = vi.fn();
  const session = { siteTemplateOverride: undefined, log: { warn } } as unknown as ISession;
  session.store = createStore(
    rootReducer,
    applyMiddleware(
      createSiteTemplateMiddleware({
        getLogger: () => session.log,
        getOverride: () => session.siteTemplateOverride,
      }),
    ),
  );
  session.log = { warn } as unknown as Logger;
  session.store.dispatch(
    config.actions.receiveSiteConfig({ path: '/site', template: FILE_TEMPLATE }),
  );
  session.store.dispatch(config.actions.receiveCurrentSitePath({ path: '/site' }));
  const current = () => selectors.selectCurrentSiteConfig(session.store.getState())?.template;
  return { session, warn, current };
}

describe('applyTemplateFlag', () => {
  test('returns the options untouched without a flag', () => {
    const { session, current } = setup();
    const opts = { watch: true };
    expect(applyTemplateFlag(session, opts)).toBe(opts);
    expect(current()).toBe(FILE_TEMPLATE);
  });

  test('drops a rejected value and warns', () => {
    const { session, warn, current } = setup();
    expect(applyTemplateFlag(session, { template: 'flag-book-theme' })).toEqual({
      template: undefined,
    });
    expect(warn.mock.calls[0][0]).toContain('Ignoring --template "flag-book-theme"');
    expect(warn.mock.calls[0][0]).toContain('Using site.template.');
    expect(session.siteTemplateOverride).toBeUndefined();
    expect(current()).toBe(FILE_TEMPLATE);
  });

  test('keeps a local template path in the options', () => {
    const { session, warn, current } = setup();
    expect(applyTemplateFlag(session, { template: themeDir })).toEqual({ template: themeDir });
    expect(session.siteTemplateOverride).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
    expect(current()).toBe(FILE_TEMPLATE);
  });

  test('turns a github zip into an override of the site config', () => {
    const { session, warn, current } = setup();
    const url = 'https://github.com/org/flag-zip/archive/refs/tags/v2.0.0.zip';
    expect(applyTemplateFlag(session, { template: url })).toEqual({ template: undefined });
    expect(session.siteTemplateOverride).toBe(url);
    expect(current()).toBe(url);
    expect(warn).not.toHaveBeenCalled();
  });

  test('resolves the curvenote name with a ref', () => {
    const { session, current } = setup();
    applyTemplateFlag(session, { template: 'curvenote@v2.3.1' });
    expect(current()).toBe('https://github.com/curvenote-themes/curvenote/archive/v2.3.1.zip');
  });

  test('converts a repository reference', () => {
    const { session, current } = setup();
    applyTemplateFlag(session, { template: 'https://github.com/org/flag-repo@v3' });
    expect(current()).toBe('https://github.com/org/flag-repo/archive/v3.zip');
  });

  test('a blank flag is ignored', () => {
    const { session, current } = setup();
    expect(applyTemplateFlag(session, { template: '  ' })).toEqual({ template: undefined });
    expect(current()).toBe(FILE_TEMPLATE);
    expect(current()).not.toBe(DEFAULT_SITE_TEMPLATE_URL);
  });
});
