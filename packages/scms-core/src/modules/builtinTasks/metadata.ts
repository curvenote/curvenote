import { clientHasScope, scopes, toScopeHolder, type ScopeHolder } from '../../scopes.js';
import { BUILTIN_TASK_IDS } from './ids.js';

/**
 * Server-safe list of built-in dashboard tasks (id + optional scopes).
 * Keep in sync with task definitions in `registry.tsx`.
 */
export const BUILTIN_TASK_META: ReadonlyArray<{ id: string; scopes?: string[] }> = [
  { id: BUILTIN_TASK_IDS.automatedChecks, scopes: [scopes.app.works.checks.feature] },
];

/** Every task scope, by `clientHasScope`: an admin passes only through admin_bypass. */
function taskVisibleForScopes(taskScopes: string[] | undefined, user: ScopeHolder): boolean {
  return (taskScopes ?? []).every((s) => clientHasScope(user, s));
}

/**
 * Returns built-in task ids listed in config, in list order, scoped to the user.
 * Unknown ids are skipped.
 */
export function getAllowedBuiltinTaskIds(
  builtinsConfig: string[] | undefined,
  userScopes: ScopeHolder | string[],
): string[] {
  const holder = toScopeHolder(userScopes);
  const metaById = new Map(BUILTIN_TASK_META.map((m) => [m.id, m]));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of builtinsConfig ?? []) {
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    const meta = metaById.get(id);
    if (!meta) continue;
    if (!taskVisibleForScopes(meta.scopes, holder)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
