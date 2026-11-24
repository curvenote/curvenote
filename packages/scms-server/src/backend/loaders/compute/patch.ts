import type {
  JupyterFeatureConfig,
  JupyterUIThemeConfig,
  SiteThemeConfig,
} from '@curvenote/common';
import type { ComputeHubKindValue } from '@curvenote/scms-core';

type JupyterConfig = JupyterUIThemeConfig & JupyterFeatureConfig;

/** The fields of a `ComputeHub` row the theme needs. */
export type ComputeHubRow = {
  kind: ComputeHubKindValue;
  url: string;
  title: string;
  description: string | null;
  icon: string | null;
  client_proxy_url: string | null;
  git_puller_target_path: string | null;
};

/** A `SiteComputeHub` row with its hub, and its kind's name for a per-kind row. */
export type SiteComputeHubLink = {
  compute_hub: ComputeHubRow;
  kind: { name: string } | null;
};

/** The `jupyter` keys a hub sets. Patching sets these and removes any other value of them. */
export const COMPUTE_HUB_KEYS = ['binderUrlOverride', 'dedicatedHub'] as const;

/** A hub as the theme reads it: Binder's URL, or a dedicated JupyterHub. */
export function computeHubThemeKeys(hub: ComputeHubRow): JupyterConfig {
  if (hub.kind === 'BINDERHUB') return { binderUrlOverride: hub.url };
  return {
    dedicatedHub: {
      url: hub.url,
      title: hub.title,
      ...(hub.description ? { description: hub.description } : {}),
      ...(hub.icon ? { icon: hub.icon } : {}),
      ...(hub.client_proxy_url ? { clientProxyUrl: hub.client_proxy_url } : {}),
      ...(hub.git_puller_target_path ? { gitPullerTargetPath: hub.git_puller_target_path } : {}),
    },
  };
}

function asObject<T>(value: unknown): T | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as T) : undefined;
}

function withoutHubKeys(config: JupyterConfig | undefined): JupyterConfig | undefined {
  if (!config) return config;
  const rest = { ...config };
  for (const key of COMPUTE_HUB_KEYS) delete rest[key];
  return rest;
}

function hasKeys(config: object | undefined) {
  return !!config && Object.keys(config).length > 0;
}

/**
 * Patch the hubs a site uses into its theme config, so the site API sends what the theme has
 * always read. The site's hub goes in `jupyter`, and is removed from `articles.jupyter`, which
 * would otherwise win. A kind's hub goes in its `articles.byKind` entry, under the key the theme
 * looks up (the kind's name, else its name in lower case).
 *
 * A theme turns compute on when any `jupyter` key reaches an article, so a hub is only patched
 * where compute is already set up: adding it to a site or kind with no `jupyter` settings would
 * switch compute on. With no links the theme config is returned as it is, so a site that hasn't
 * saved Site > Compute yet keeps the settings in its theme config.
 */
export function patchComputeHubs(
  themeConfig: SiteThemeConfig | undefined,
  links: SiteComputeHubLink[],
): SiteThemeConfig | undefined {
  if (!themeConfig || links.length === 0) return themeConfig;
  let site = asObject<JupyterConfig>(themeConfig.jupyter);
  let articles = asObject<JupyterConfig>(themeConfig.articles?.jupyter);
  const byKind = { ...themeConfig.articles?.byKind };

  const siteLink = links.find((link) => !link.kind);
  if (siteLink && (hasKeys(site) || hasKeys(articles))) {
    site = { ...withoutHubKeys(site), ...computeHubThemeKeys(siteLink.compute_hub) };
    articles = withoutHubKeys(articles);
  }

  for (const link of links) {
    if (!link.kind) continue;
    const name = link.kind.name;
    const key = byKind[name] ? name : byKind[name.toLowerCase()] ? name.toLowerCase() : name;
    const options = byKind[key] ?? {};
    const own = asObject<JupyterConfig>(options.jupyter);
    if (!hasKeys(site) && !hasKeys(articles) && !hasKeys(own)) continue;
    byKind[key] = {
      ...options,
      jupyter: { ...withoutHubKeys(own), ...computeHubThemeKeys(link.compute_hub) },
    };
  }

  const patched: SiteThemeConfig = { ...themeConfig };
  if (site) patched.jupyter = site;
  if (themeConfig.articles || articles || Object.keys(byKind).length > 0) {
    patched.articles = { ...themeConfig.articles };
    if (hasKeys(articles)) patched.articles.jupyter = articles;
    else delete patched.articles.jupyter;
    if (Object.keys(byKind).length > 0) patched.articles.byKind = byKind;
  }
  return patched;
}

function namesServer(config: JupyterConfig | undefined) {
  return !!config && COMPUTE_HUB_KEYS.some((key) => config[key]);
}

/**
 * Whether the theme config names a server anywhere a theme reads one: a site with none and no
 * hub has no compute, as the theme would otherwise fall back to mybinder.org.
 */
export function themeConfigNamesServer(themeConfig: SiteThemeConfig | undefined) {
  if (!themeConfig) return false;
  return (
    namesServer(asObject(themeConfig.jupyter)) ||
    namesServer(asObject(themeConfig.articles?.jupyter)) ||
    Object.values(themeConfig.articles?.byKind ?? {}).some((options) =>
      namesServer(asObject(options?.jupyter)),
    )
  );
}

/** The theme config with every `jupyter` key removed, so no theme turns compute on. */
export function withoutCompute(
  themeConfig: SiteThemeConfig | undefined,
): SiteThemeConfig | undefined {
  if (!themeConfig) return themeConfig;
  const { jupyter: _site, ...patched } = themeConfig;
  if (themeConfig.articles) {
    const { jupyter: _articles, ...articles } = themeConfig.articles;
    if (articles.byKind) {
      articles.byKind = Object.fromEntries(
        Object.entries(articles.byKind).map(([key, options]) => {
          const { jupyter: _kind, ...rest } = options ?? {};
          return [key, rest];
        }),
      );
    }
    patched.articles = articles;
  }
  return patched;
}
