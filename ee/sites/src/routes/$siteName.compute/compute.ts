import type {
  JupyterFeatureConfig,
  JupyterUIThemeConfig,
  SiteThemeConfig,
} from '@curvenote/common';

/** A `jupyter` block of a site's theme config, at any of its three levels. */
export type JupyterConfig = JupyterUIThemeConfig & JupyterFeatureConfig;
export type DedicatedHub = NonNullable<JupyterFeatureConfig['dedicatedHub']>;

/**
 * The `jupyter` settings this page edits. Any other key in a `jupyter` block (`errorTray`, say)
 * is left as it is.
 */
export const COMPUTE_KEYS = [
  'enable',
  'notebookCompute',
  'figureCompute',
  'launchBinder',
  'binderUrlOverride',
  'mecaBundle',
  'openInServerRoot',
  'dedicatedHub',
] as const satisfies readonly (keyof JupyterConfig)[];

export type ComputeKey = (typeof COMPUTE_KEYS)[number];
export type ComputeSettings = Pick<JupyterConfig, ComputeKey>;

/**
 * Where a site keeps its `jupyter` settings. A theme merges them in this order for an article of
 * a given kind, later levels winning (`resolveArticleConfigOptions` in the themes):
 * `theme_config.jupyter`, then `theme_config.articles.jupyter`, then
 * `theme_config.articles.byKind[kind].jupyter`.
 */
export type ComputeLevels = {
  site: JupyterConfig;
  articles: JupyterConfig;
  byKind: Record<string, JupyterConfig>;
};

function asObject<T>(value: unknown): T | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as T) : undefined;
}

export function readComputeLevels(themeConfig: SiteThemeConfig | undefined): ComputeLevels {
  const byKind = Object.fromEntries(
    Object.entries(themeConfig?.articles?.byKind ?? {}).flatMap(([kind, options]) => {
      const jupyter = asObject<JupyterConfig>(options?.jupyter);
      return jupyter ? [[kind, jupyter]] : [];
    }),
  );
  return {
    site: asObject<JupyterConfig>(themeConfig?.jupyter) ?? {},
    articles: asObject<JupyterConfig>(themeConfig?.articles?.jupyter) ?? {},
    byKind,
  };
}

/** The `byKind` key a theme reads for this kind: its own name, else its name in lower case. */
export function byKindKey(levels: ComputeLevels, kindName: string): string {
  if (levels.byKind[kindName]) return kindName;
  if (levels.byKind[kindName.toLowerCase()]) return kindName.toLowerCase();
  return kindName;
}

function pickComputeSettings(config: JupyterConfig): ComputeSettings {
  return Object.fromEntries(
    COMPUTE_KEYS.filter((key) => config[key] !== undefined).map((key) => [key, config[key]]),
  ) as ComputeSettings;
}

/** What every article gets before any per-kind override. */
export function siteComputeSettings(levels: ComputeLevels): ComputeSettings {
  return pickComputeSettings({ ...levels.site, ...levels.articles });
}

/** A kind's own overrides. */
export function kindOverrides(levels: ComputeLevels, kindName: string): ComputeSettings {
  return pickComputeSettings(levels.byKind[byKindKey(levels, kindName)] ?? {});
}

/** What an article of this kind gets. */
export function kindComputeSettings(levels: ComputeLevels, kindName: string): ComputeSettings {
  return { ...siteComputeSettings(levels), ...kindOverrides(levels, kindName) };
}

/**
 * A theme turns compute on when any `jupyter` setting reaches the article and `enable` isn't
 * `false` (and the project has `jupyter` set too, which is up to each project).
 */
export function isComputeOn(settings: ComputeSettings): boolean {
  return Object.keys(settings).length > 0 && settings.enable !== false;
}

/** Where code runs for these settings. A dedicated hub is used instead of Binder. */
export function computeServer(
  settings: ComputeSettings,
): { kind: 'hub'; url: string } | { kind: 'binder'; url?: string } {
  if (settings.dedicatedHub?.url) return { kind: 'hub', url: settings.dedicatedHub.url };
  return { kind: 'binder', url: settings.binderUrlOverride };
}

/**
 * The keys a compute hub sets. The site API patches them in from the hubs a site uses, so this
 * page only saves them to keep a server that isn't registered.
 */
export const SERVER_KEYS = ['binderUrlOverride', 'dedicatedHub'] as const;

/** Just the server keys of these settings. */
export function serverSettings(settings: ComputeSettings): ComputeSettings {
  return Object.fromEntries(
    SERVER_KEYS.filter((key) => settings[key] !== undefined).map((key) => [key, settings[key]]),
  ) as ComputeSettings;
}

/** These settings without their server keys. */
export function withoutServer(settings: ComputeSettings): ComputeSettings {
  return Object.fromEntries(
    Object.entries(settings).filter(([key]) => !(SERVER_KEYS as readonly string[]).includes(key)),
  ) as ComputeSettings;
}

/** A setting's value as the theme reads it: a missing flag is off. */
function effective(key: ComputeKey, value: unknown) {
  if (value !== undefined) return value;
  if (key === 'binderUrlOverride' || key === 'dedicatedHub') return undefined;
  // `enable` is the exception: unset means on, once there are settings at all
  return key === 'enable' ? undefined : false;
}

function sameValue(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function withoutEmptyJupyter<T extends { jupyter?: JupyterConfig }>(options: T): T {
  if (options.jupyter && Object.keys(options.jupyter).length === 0) {
    const { jupyter, ...rest } = options; // eslint-disable-line @typescript-eslint/no-unused-vars
    return rest as T;
  }
  return options;
}

/**
 * Save the site-wide settings, keeping each key where it already lives: a key set in
 * `articles.jupyter` is updated there, any other in `theme_config.jupyter`. A setting that comes
 * out the same as before isn't written, so saving doesn't add `false` for every unset flag. A
 * cleared setting is removed from both levels, so a shadowed value can't reappear.
 */
export function applySiteCompute(
  themeConfig: SiteThemeConfig | undefined,
  next: ComputeSettings,
): SiteThemeConfig {
  const levels = readComputeLevels(themeConfig);
  const current = siteComputeSettings(levels);
  const site: JupyterConfig = { ...levels.site };
  const articles: JupyterConfig = { ...levels.articles };

  for (const key of COMPUTE_KEYS) {
    const value = next[key];
    if (sameValue(effective(key, value), effective(key, current[key]))) continue;
    if (value === undefined) {
      delete site[key];
      delete articles[key];
    } else if (key in articles) {
      (articles as Record<string, unknown>)[key] = value;
    } else {
      (site as Record<string, unknown>)[key] = value;
    }
  }

  const updated = withoutEmptyJupyter({ ...themeConfig, jupyter: site });
  if (themeConfig?.articles || Object.keys(articles).length > 0) {
    updated.articles = withoutEmptyJupyter({ ...themeConfig?.articles, jupyter: articles });
  }
  return updated;
}

/**
 * Save a kind's overrides, replacing the ones it had. A key missing from `overrides` inherits
 * from the site again. Keys this page doesn't edit, and the kind's other article options, stay.
 */
export function applyKindCompute(
  themeConfig: SiteThemeConfig | undefined,
  kindName: string,
  overrides: ComputeSettings,
): SiteThemeConfig {
  const levels = readComputeLevels(themeConfig);
  const key = byKindKey(levels, kindName);
  const byKind = { ...themeConfig?.articles?.byKind };
  const existing = byKind[key] ?? {};
  const kept = Object.fromEntries(
    Object.entries(asObject<JupyterConfig>(existing.jupyter) ?? {}).filter(
      ([name]) => !(COMPUTE_KEYS as readonly string[]).includes(name),
    ),
  );
  const options = withoutEmptyJupyter({
    ...existing,
    jupyter: { ...kept, ...pickComputeSettings(overrides) },
  });
  if (Object.keys(options).length > 0) byKind[key] = options;
  else delete byKind[key];

  const { byKind: _drop, ...articles } = themeConfig?.articles ?? {}; // eslint-disable-line @typescript-eslint/no-unused-vars
  return {
    ...themeConfig,
    articles: Object.keys(byKind).length > 0 ? { ...articles, byKind } : articles,
  };
}
