import type { ExtensionConfig } from './types.js';

function isEnabledExtensionConfig(config: unknown): config is ExtensionConfig {
  return (
    typeof config === 'object' && config !== null && (config as ExtensionConfig).enabled !== false
  );
}

export function getEnabledExtensionConfigs(appConfig: AppConfig): Record<string, ExtensionConfig> {
  const configs = (appConfig.app.extensions as Record<string, unknown> | undefined) ?? {};
  return Object.fromEntries(
    Object.entries(configs).filter(([, config]) => isEnabledExtensionConfig(config)),
  ) as Record<string, ExtensionConfig>;
}

export function getExtensionConfig(
  appConfig: AppConfig,
  extensionId: string,
): ExtensionConfig | undefined {
  return getEnabledExtensionConfigs(appConfig)[extensionId];
}
