// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import type { SiteThemeConfig } from '@curvenote/common';
import {
  applyKindCompute,
  applySiteCompute,
  computeServer,
  isComputeOn,
  kindComputeSettings,
  kindOverrides,
  readComputeLevels,
  siteComputeSettings,
} from './compute.js';

// A site with compute set at both levels (new sites start with none: see routes/sites/actionHelpers.server.ts)
const newSite: SiteThemeConfig = {
  colors: { primary: '#0154a4' },
  jupyter: { mecaBundle: true, binderUrlOverride: 'https://binder.example.com/' },
  articles: {
    grid: 'article-left-grid',
    jupyter: { launchBinder: true, figureCompute: true, notebookCompute: true },
  },
};

describe('reading the levels', () => {
  test('site settings merge theme_config.jupyter and articles.jupyter, articles winning', () => {
    const levels = readComputeLevels({
      jupyter: { mecaBundle: true, launchBinder: false },
      articles: { jupyter: { launchBinder: true } },
    });
    expect(siteComputeSettings(levels)).toEqual({ mecaBundle: true, launchBinder: true });
  });

  test('a kind overrides the site, matched by name or by name in lower case', () => {
    const levels = readComputeLevels({
      ...newSite,
      articles: { ...newSite.articles, byKind: { preprint: { jupyter: { mecaBundle: false } } } },
    });
    expect(kindOverrides(levels, 'Preprint')).toEqual({ mecaBundle: false });
    expect(kindComputeSettings(levels, 'Preprint')).toMatchObject({
      mecaBundle: false,
      launchBinder: true,
    });
    expect(kindOverrides(levels, 'Article')).toEqual({});
  });

  test('ignores keys this page does not edit and jupyter values that are not objects', () => {
    const levels = readComputeLevels({
      jupyter: { errorTray: true, notebookCompute: true },
      articles: { jupyter: true as never },
    });
    expect(siteComputeSettings(levels)).toEqual({ notebookCompute: true });
  });
});

describe('isComputeOn and computeServer', () => {
  test('compute is on with any setting, unless enable is false', () => {
    expect(isComputeOn({})).toBe(false);
    expect(isComputeOn({ launchBinder: true })).toBe(true);
    expect(isComputeOn({ launchBinder: true, enable: false })).toBe(false);
  });

  test('a dedicated hub is used instead of Binder', () => {
    expect(computeServer({ binderUrlOverride: 'https://b' })).toEqual({
      kind: 'binder',
      url: 'https://b',
    });
    expect(
      computeServer({
        binderUrlOverride: 'https://b',
        dedicatedHub: { url: 'https://h', title: 'H' },
      }),
    ).toEqual({ kind: 'hub', url: 'https://h' });
  });
});

describe('applySiteCompute', () => {
  test('writes each key back to the level it came from', () => {
    const updated = applySiteCompute(newSite, {
      ...siteComputeSettings(readComputeLevels(newSite)),
      binderUrlOverride: 'https://other.example.com/',
      launchBinder: false,
    });
    expect(updated.jupyter).toEqual({
      mecaBundle: true,
      binderUrlOverride: 'https://other.example.com/',
    });
    expect(updated.articles).toEqual({
      grid: 'article-left-grid',
      jupyter: { launchBinder: false, figureCompute: true, notebookCompute: true },
    });
    expect(updated.colors).toEqual(newSite.colors);
  });

  test('puts new keys in theme_config.jupyter', () => {
    const updated = applySiteCompute(newSite, {
      ...siteComputeSettings(readComputeLevels(newSite)),
      openInServerRoot: true,
    });
    expect(updated.jupyter).toEqual({ ...newSite.jupyter, openInServerRoot: true });
    expect(updated.articles).toEqual(newSite.articles);
  });

  test('a cleared setting is removed from both levels', () => {
    const updated = applySiteCompute(
      {
        jupyter: { binderUrlOverride: 'https://a' },
        articles: { jupyter: { binderUrlOverride: 'https://b' } },
      },
      { binderUrlOverride: undefined },
    );
    expect(updated.jupyter).toBeUndefined();
    expect(updated.articles).toEqual({});
  });

  test('turns compute on for a site with no settings', () => {
    const updated = applySiteCompute({ colors: {} }, { enable: true, notebookCompute: true });
    expect(updated).toEqual({ colors: {}, jupyter: { enable: true, notebookCompute: true } });
  });

  test('leaves keys it does not edit, and per-kind settings, alone', () => {
    const themeConfig: SiteThemeConfig = {
      jupyter: { errorTray: true, allowLite: true, mecaBundle: true },
      articles: { byKind: { preprint: { jupyter: { mecaBundle: false } } } },
    };
    const updated = applySiteCompute(themeConfig, { mecaBundle: false });
    expect(updated.jupyter).toEqual({ errorTray: true, allowLite: true, mecaBundle: false });
    expect(updated.articles?.byKind).toEqual(themeConfig.articles?.byKind);
  });
});

describe('applyKindCompute', () => {
  test('replaces a kind’s overrides and keeps its other options', () => {
    const themeConfig: SiteThemeConfig = {
      ...newSite,
      articles: {
        ...newSite.articles,
        byKind: { preprint: { grid: 'x', jupyter: { mecaBundle: false, errorTray: true } } },
      },
    };
    const updated = applyKindCompute(themeConfig, 'Preprint', { launchBinder: false });
    expect(updated.articles?.byKind).toEqual({
      preprint: { grid: 'x', jupyter: { errorTray: true, launchBinder: false } },
    });
    expect(updated.articles?.jupyter).toEqual(newSite.articles?.jupyter);
    expect(updated.jupyter).toEqual(newSite.jupyter);
  });

  test('clearing every override removes the kind’s entry', () => {
    const themeConfig: SiteThemeConfig = {
      articles: { byKind: { Article: { jupyter: { mecaBundle: false } } } },
    };
    expect(applyKindCompute(themeConfig, 'Article', {})).toEqual({ articles: {} });
  });

  test('adds an entry for a kind with no overrides yet', () => {
    const updated = applyKindCompute(newSite, 'Article', {
      dedicatedHub: { url: 'https://hub.example.com', title: 'Hub' },
    });
    expect(updated.articles?.byKind).toEqual({
      Article: { jupyter: { dedicatedHub: { url: 'https://hub.example.com', title: 'Hub' } } },
    });
  });
});
