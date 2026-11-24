/**
 * The config this process loaded, for the scope helpers' modes.
 *
 * `getConfig` notes the config here once, when it first loads it, and the config is the same for
 * every request the process serves. `authzEnforceMode` reads the modes from it, so a helper answers
 * in the same mode in every process and on the first request, whatever wrapper (or none) the code
 * went through: `/v1/etl/register-work` builds its own Context, and job and cron code may call a
 * helper before any `withContext` has run. A request never changes it.
 *
 * Nothing else is imported here, so `app-config.server.ts` can note the config without importing
 * the authz modules.
 */
export type AuthzLoadedConfig = { api?: { authzEnforce?: unknown } };

let loaded: AuthzLoadedConfig | null = null;
let version = 0;

/** Called by getConfig when it loads the config (and by tests). null forgets it. */
export function noteLoadedAuthzConfig(config: AuthzLoadedConfig | null | undefined): void {
  loaded = config ?? null;
  version += 1;
}

/** The loaded config, or null before getConfig has loaded one in this process. */
export function loadedAuthzConfig(): AuthzLoadedConfig | null {
  return loaded;
}

/** Changes whenever the noted config does, so a reader can cache what it derives from it. */
export function loadedAuthzConfigVersion(): number {
  return version;
}
