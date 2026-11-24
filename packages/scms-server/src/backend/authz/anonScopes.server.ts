/**
 * The ANON system role's scopes, for the anonymous principal.
 *
 * A request with no user is decided from these scopes (as `all` grants, `via: 'anon_role'`) plus
 * the site's virtual roles. `withContext` primes them for such a request while the shadow is on;
 * the shadow reads them synchronously. They are read from the ANON `SystemRoleScope` row through
 * `getSystemRoleScopeConfig` (code default `[]` when there is no row), with `system:*` and the
 * role-unholdable scopes (`machine:*`, `job:read`, `job:update`) dropped, and cached per process
 * for `ANON_SCOPES_TTL_MS`.
 *
 * Nothing here throws: a read error keeps the last value (or `[]`) and writes one
 * `[authz-shadow] error` line per process.
 *
 * Staleness: the cache is per process. A save or reset of the ANON row at
 * /app/system/roles calls `invalidateAnonScopes`, so the process that served it reads the row on
 * its next request; every other process keeps answering from its last read for up to
 * `ANON_SCOPES_TTL_MS` (a minute), and an anonymous check in `scopes` mode follows the old scopes
 * there until then.
 */
import { SystemRole } from '@curvenote/scms-db';
import { getSystemRoleScopeConfig } from '../roles.server.js';
import { allowedSystemRoleScopes } from './systemScopes.server.js';

export const ANON_SCOPES_TTL_MS = 60_000;

/** The shadow's log tag (`AUTHZ_SHADOW_TAG`), repeated so this module does not import the shadow. */
const TAG = '[authz-shadow]';

let cached: string[] = [];
let loadedAt: number | undefined;
let inflight: Promise<void> | null = null;
let errorReported = false;

function reportError(err: unknown) {
  if (errorReported) return;
  errorReported = true;
  try {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : 'unknown error';
    console.error(TAG, 'error', `anon scopes: ${message}`);
  } catch {
    // never let the shadow break a request
  }
}

async function load(): Promise<void> {
  try {
    const config = await getSystemRoleScopeConfig(SystemRole.ANON);
    cached = allowedSystemRoleScopes(SystemRole.ANON, config.scopes);
  } catch (err) {
    reportError(err);
  } finally {
    // a failed read is retried after the TTL too, so a database outage is not read on every request
    loadedAt = Date.now();
    inflight = null;
  }
}

/**
 * Reads the ANON SystemRoleScope row through getSystemRoleScopeConfig (code default [] when absent),
 * drops system:* and the role-unholdable scopes (allowedSystemRoleScopes), caches it per process for ANON_SCOPES_TTL_MS. Never throws:
 * a read error keeps the last value (or []) and logs one '[authz-shadow] error' line per process.
 */
export function primeAnonScopes(): Promise<void> {
  try {
    if (loadedAt !== undefined && Date.now() - loadedAt < ANON_SCOPES_TTL_MS) {
      return Promise.resolve();
    }
    if (!inflight) inflight = load();
    return inflight;
  } catch (err) {
    reportError(err);
    return Promise.resolve();
  }
}

/** The cached ANON scopes, or [] before the first prime. Synchronous. */
export function currentAnonScopes(): string[] {
  return [...cached];
}

/**
 * Makes the next `primeAnonScopes` read the ANON row again, whatever the TTL says.
 * The last value is served until then. Called when the ANON row is saved or reset.
 */
export function invalidateAnonScopes(): void {
  loadedAt = undefined;
}

/** Tests only. */
export function resetAnonScopesCache(): void {
  cached = [];
  loadedAt = undefined;
  inflight = null;
  errorReported = false;
}
