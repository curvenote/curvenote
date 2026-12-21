import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadValidatedConfig } from '@app-config/config';
import { defaultAliases } from '@app-config/node';

/** One configured provider binding (credentials, signing secret, target plugin). */
export type ServiceInstanceConfig = {
  serviceName: string;
  apiKey: string;
  apiUrl: string;
  /** Webhook signing secret. Unset for a provider that sends no webhooks (ingest and configure refuse). */
  signingSecret?: string;
  integrationName: string;
  integrationVersion: string;
  /** Provider model selector, for plugins that have one. */
  model?: string;
  /** Plugin-specific settings, passed to the plugin as `credentials.options`. */
  options?: Record<string, unknown>;
};

export type RelayAppConfig = {
  port: number;
  apiKey: string;
  /** Additional named client keys the bearer check accepts, as `{ <client name>: <key> }`. */
  clientKeys?: Record<string, string>;
  publicBaseUrl?: string;
  webhookBaseUrl?: string;
  /** Allowed base URLs for notify callbacks (origin-only or origin + path prefix). */
  notifyUrlAllowlist?: string[];
  /**
   * Allowed base URLs for `files[].url` at upload (same matching as notifyUrlAllowlist). When
   * set, every file URL must match or the upload is refused (400). A plugin that
   * fetches the file itself can refuse to run without it.
   */
  fileUrlAllowlist?: string[];
  /** Standard Webhooks secret that signs forwarded notifies. Unset: notifies are unsigned. */
  notifySigningSecret?: string;
  /** Map keys are service instance ids (URL segment `instances/:instanceId`). */
  instances: Record<string, ServiceInstanceConfig>;
};

const relayRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

let loaded: RelayAppConfig | undefined;

/** Loads `.app-config*.yml` under `apps/relay` (use `.yml`, not `.yaml`/`.json`). */
export async function loadRelayConfig(): Promise<RelayAppConfig> {
  if (loaded) {
    return loaded;
  }
  const { fullConfig } = await loadValidatedConfig(
    {
      directory: relayRoot,
      environmentAliases: { ...defaultAliases, stage: 'staging' },
    },
    { directory: relayRoot },
  );
  loaded = fullConfig as RelayAppConfig;
  return loaded;
}

/** Replaces the loaded configuration (tests and local harnesses that do not read config files). */
export function setRelayConfig(config: RelayAppConfig): void {
  loaded = config;
}

export function relayConfig(): RelayAppConfig {
  if (!loaded) {
    throw new Error('Relay configuration not loaded; call loadRelayConfig() at startup');
  }
  return loaded;
}

export function getInstanceConfig(instanceId: string): ServiceInstanceConfig {
  const cfg = relayConfig();
  const instance = cfg.instances[instanceId];
  if (!instance) {
    throw new Error(`Unknown service instance: "${instanceId}"`);
  }
  return instance;
}

export function instanceCredentials(instance: ServiceInstanceConfig): Record<string, unknown> {
  return {
    apiKey: instance.apiKey,
    apiUrl: instance.apiUrl,
    integrationName: instance.integrationName,
    integrationVersion: instance.integrationVersion,
    ...(instance.model ? { model: instance.model } : {}),
    ...(instance.options ? { options: instance.options } : {}),
  };
}
