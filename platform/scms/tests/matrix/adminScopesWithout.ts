/**
 * "An admin without one scope" in the persona sweep. System scopes come from the one shared ADMIN
 * `SystemRoleScope` row, and custom roles may not hold `system:*`, so a group with
 * `admin_scopes_without: [<scope>]` rewrites the ADMIN row without those
 * scopes before its rows run and restores it after: exactly as it was, or deleting it when there was
 * none. The sweep's groups run one after another in one file, so no other group sees the change.
 */
import { flattenScopeTree, system } from '@curvenote/scms-core';

/** The ADMIN `SystemRoleScope` row, as the sweep reads and restores it. */
export type AdminRoleScopeRow = {
  scopes: string[];
  date_created: string;
  date_modified: string;
};

/** Reads and writes the ADMIN row (Prisma in the sweep, memory in the unit test). */
export type AdminRoleScopeStore = {
  read(): Promise<AdminRoleScopeRow | null>;
  write(row: AdminRoleScopeRow): Promise<void>;
  remove(): Promise<void>;
};

const SYSTEM_SCOPES = new Set(flattenScopeTree(system));

/**
 * What is wrong with a group's `admin_scopes_without`: each entry must be a `system:` scope, and
 * not `system:admin`, the System area's gate (without it every row of the group would answer
 * differently, and testing that refusal is not this sweep's job).
 */
export function adminScopesWithoutProblems(scopes: readonly string[]): string[] {
  const problems: string[] = [];
  for (const scope of scopes) {
    if (scope === system.admin) {
      problems.push(`${scope} is the System area's gate: a group cannot go without it`);
    } else if (!SYSTEM_SCOPES.has(scope)) {
      problems.push(`${scope} is not a system: scope`);
    }
  }
  return problems;
}

/**
 * Writes the ADMIN row without `scopes`, starting from the row, or from `codeDefault` (ADMIN's
 * code default) when there is none. Returns the function that puts it back.
 */
export async function withoutAdminScopes(
  store: AdminRoleScopeStore,
  scopes: readonly string[],
  codeDefault: readonly string[],
): Promise<() => Promise<void>> {
  const problems = adminScopesWithoutProblems(scopes);
  if (problems.length > 0) throw new Error(`admin_scopes_without: ${problems.join('; ')}`);
  const original = await store.read();
  const now = new Date().toISOString();
  const base = original?.scopes ?? [...codeDefault];
  await store.write({
    scopes: base.filter((scope) => !scopes.includes(scope)),
    date_created: original?.date_created ?? now,
    date_modified: now,
  });
  return async () => {
    if (original) await store.write(original);
    else await store.remove();
  };
}
