// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import type { SiteThemeConfig } from '@curvenote/common';
import {
  patchComputeHubs,
  themeConfigNamesServer,
  withoutCompute,
  type ComputeHubRow,
} from './patch.js';

const binder: ComputeHubRow = {
  kind: 'BINDERHUB',
  url: 'https://binder.example.com/',
  title: 'Example Binder',
  description: null,
  icon: null,
  client_proxy_url: null,
  git_puller_target_path: null,
};

const hub: ComputeHubRow = {
  kind: 'JUPYTERHUB',
  url: 'https://hub.example.com/',
  title: 'Example Hub',
  description: 'Runs on our cluster',
  icon: null,
  client_proxy_url: 'https://proxy.example.com/',
  git_puller_target_path: null,
};

describe('patchComputeHubs', () => {
  test('leaves a site without hubs as it is', () => {
    const config: SiteThemeConfig = { jupyter: { binderUrlOverride: 'https://old.example.com/' } };
    expect(patchComputeHubs(config, [])).toBe(config);
  });

  test("puts the site's Binder in jupyter and removes it from articles.jupyter", () => {
    const config: SiteThemeConfig = {
      jupyter: { notebookCompute: true },
      articles: { jupyter: { binderUrlOverride: 'https://old.example.com/', launchBinder: true } },
    };
    expect(patchComputeHubs(config, [{ compute_hub: binder, kind: null }])).toEqual({
      jupyter: { notebookCompute: true, binderUrlOverride: 'https://binder.example.com/' },
      articles: { jupyter: { launchBinder: true } },
    });
    // The stored config is not changed
    expect(config.articles?.jupyter?.binderUrlOverride).toBe('https://old.example.com/');
  });

  test("replaces the site's Binder with a dedicated JupyterHub", () => {
    const config: SiteThemeConfig = {
      jupyter: { binderUrlOverride: 'https://old.example.com/', figureCompute: true },
    };
    expect(patchComputeHubs(config, [{ compute_hub: hub, kind: null }])?.jupyter).toEqual({
      figureCompute: true,
      dedicatedHub: {
        url: 'https://hub.example.com/',
        title: 'Example Hub',
        description: 'Runs on our cluster',
        clientProxyUrl: 'https://proxy.example.com/',
      },
    });
  });

  test('does not switch compute on for a site with no jupyter settings', () => {
    const config: SiteThemeConfig = { articles: { byKind: { Article: { hideKeywords: true } } } };
    expect(
      patchComputeHubs(config, [
        { compute_hub: binder, kind: null },
        { compute_hub: hub, kind: { name: 'Article' } },
      ]),
    ).toEqual(config);
  });

  test("puts a kind's hub under the key the theme looks up", () => {
    const config: SiteThemeConfig = {
      jupyter: { notebookCompute: true },
      articles: { byKind: { article: { jupyter: { figureCompute: true }, hideKeywords: true } } },
    };
    const patched = patchComputeHubs(config, [{ compute_hub: hub, kind: { name: 'Article' } }]);
    expect(patched?.articles?.byKind).toEqual({
      article: {
        hideKeywords: true,
        jupyter: {
          figureCompute: true,
          dedicatedHub: expect.objectContaining({ url: 'https://hub.example.com/' }),
        },
      },
    });
    expect(patched?.jupyter).toEqual({ notebookCompute: true });
  });

  test('adds an entry for a kind that has none when the site has compute', () => {
    const config: SiteThemeConfig = { jupyter: { notebookCompute: true } };
    expect(
      patchComputeHubs(config, [{ compute_hub: binder, kind: { name: 'Paper' } }])?.articles,
    ).toEqual({
      byKind: { Paper: { jupyter: { binderUrlOverride: 'https://binder.example.com/' } } },
    });
  });
});

describe('themeConfigNamesServer', () => {
  test('finds a server in the site, articles or a kind', () => {
    expect(themeConfigNamesServer({ jupyter: { binderUrlOverride: 'https://b/' } })).toBe(true);
    expect(
      themeConfigNamesServer({ articles: { jupyter: { dedicatedHub: { url: 'u', title: 't' } } } }),
    ).toBe(true);
    expect(
      themeConfigNamesServer({
        articles: { byKind: { Paper: { jupyter: { binderUrlOverride: 'https://b/' } } } },
      }),
    ).toBe(true);
  });

  test('finds none when the settings only switch compute on', () => {
    expect(themeConfigNamesServer({ jupyter: { notebookCompute: true } })).toBe(false);
    expect(themeConfigNamesServer(undefined)).toBe(false);
  });
});

describe('withoutCompute', () => {
  test('removes every jupyter setting and keeps the rest', () => {
    const config: SiteThemeConfig = {
      jupyter: { notebookCompute: true },
      articles: {
        jupyter: { launchBinder: true },
        byKind: { Paper: { jupyter: { figureCompute: true }, hideKeywords: true } },
      },
    };
    expect(withoutCompute(config)).toEqual({
      articles: { byKind: { Paper: { hideKeywords: true } } },
    });
    // The stored config is not changed
    expect(config.jupyter).toEqual({ notebookCompute: true });
  });
});
