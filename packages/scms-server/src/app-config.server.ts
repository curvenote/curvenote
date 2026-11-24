import type { ConfigLoadingOptions } from '@app-config/config';
import { loadValidatedConfig } from '@app-config/config';
import type { SchemaLoadingOptions } from '@app-config/main';
import path from 'node:path';
import { findSecretProblems, formatSecretProblems } from './config-secrets.js';
import { noteLoadedAuthzConfig } from './backend/authz/loadedConfig.server.js';

let config: Awaited<ReturnType<typeof loadValidatedConfig>> | null = null;
let secretsChecked = false;

/**
 * Logs one error line naming the signing secrets that share a value or hold a control character
 * (or, outside test, ci-test and development, are short or sample values). Runs once per process and never throws: the
 * build stops a bad config, and one that got past it must not take the site down.
 */
function reportSecretProblems(loaded: NonNullable<typeof config>) {
  if (secretsChecked) return;
  secretsChecked = true;
  try {
    const problems = findSecretProblems(loaded.fullConfig, loaded.environment);
    if (problems.length === 0) return;
    console.error(
      `[app-config] Signing secret problems (environment: ${loaded.environment ?? 'not set'}): ${formatSecretProblems(problems)}. Give each signing secret its own random value of at least 32 characters.`,
    );
  } catch {
    // The check must never stop the server
  }
}

export async function getConfig(
  configOptions?: ConfigLoadingOptions,
  schemaOptions?: SchemaLoadingOptions,
): Promise<AppConfig> {
  const localConfigOptions = {
    directory: process.env.VITE_APP_CONFIG_DIRECTORY
      ? path.resolve(process.cwd(), process.env.VITE_APP_CONFIG_DIRECTORY)
      : undefined,
    ...configOptions,
  };

  const localSchemaOptions = {
    directory: process.env.VITE_APP_CONFIG_SCHEMA_DIRECTORY
      ? path.resolve(process.cwd(), process.env.VITE_APP_CONFIG_SCHEMA_DIRECTORY)
      : undefined,
    ...schemaOptions,
  };

  if (!config) {
    // in production we are expecting this to load without issue from the APP_CONFIG environment variable
    // in development we are relying on the config having been loaded in app/routes.ts
    config = await loadValidatedConfig(localConfigOptions, localSchemaOptions);
    reportSecretProblems(config);
    // The scope helpers read their modes (api.authzEnforce) from this config, the same for
    // every request the process serves
    noteLoadedAuthzConfig(config.fullConfig as { api?: { authzEnforce?: unknown } });
  }

  return config.fullConfig as unknown as AppConfig;
}
