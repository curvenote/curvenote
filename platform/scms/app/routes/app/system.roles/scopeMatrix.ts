import {
  SCOPE_ALIASES,
  app,
  canonicalScopes,
  flattenScopeTree,
  isAnonUnholdableScope,
  isRoleUnholdableScope,
  scopes,
  site,
  work,
} from '@curvenote/scms-core';

/**
 * The System Roles scope matrix: which scopes it lists, in which groups, and what each cell means
 * for a role. Pure, so the screen and its tests share one copy of each rule. The rules mirror what
 * the save action refuses (`systemRoleActionHelpers.server.ts`) and what the role readers drop
 * (`allowedSystemRoleScopes`), so the matrix never offers a scope the server would refuse.
 */

/** Columns, left to right: from the least access to the most. */
export const MATRIX_ROLE_ORDER: readonly string[] = [
  'ANON',
  'USER',
  'SERVICE',
  'ADMIN',
  'SYSTEM_SERVICE',
];

/**
 * `site:` and `work:` scopes that name no single site or work. The server has no list of these
 * yet: #583 adds one (`ROOT_RESOURCE_SCOPES` in scms-core), and this should then import it.
 */
const ROOT_RESOURCE_SCOPES: readonly string[] = [site.create, work.create, work.list];

/** An extension's registered scopes, keyed by the extension's id. */
export interface ExtensionScopes {
  id: string;
  scopes: string[];
}

export interface ScopeGroupRow {
  scope: string;
  /** The extension that registers it (ext: group only). */
  extension?: string;
}

export interface ScopeGroup {
  key: string;
  title: string;
  /** The rule for the whole group, shown in its header. */
  description: string;
  rows: ScopeGroupRow[];
}

const GROUP_DESCRIPTIONS: Record<string, string> = {
  app: 'Platform features and actions',
  ext: 'Registered by the installed extensions',
  job: 'job:read and job:update come from owning a job: no role holds them',
  machine: 'Carried by job and cron tokens only: no role holds them',
  site: 'On a system role, a grant on every site. Never on ANON',
  system: 'Privileged. ADMIN and SYSTEM_SERVICE only',
  work: 'On a system role, a grant on every work. Never on ANON',
};

/** The core prefix groups and one ext: group, in alphabetical order of their titles. */
export function scopeGroups(extensions: readonly ExtensionScopes[]): ScopeGroup[] {
  const core = (['app', 'job', 'machine', 'site', 'system', 'work'] as const).map((key) => ({
    key,
    title: `${key}:`,
    description: GROUP_DESCRIPTIONS[key],
    rows: flattenScopeTree(scopes[key]).map((scope) => ({ scope })),
  }));
  const extRows = new Map<string, ScopeGroupRow>();
  for (const extension of extensions) {
    for (const scope of extension.scopes) {
      if (!extRows.has(scope)) extRows.set(scope, { scope, extension: extension.id });
    }
  }
  const groups: ScopeGroup[] = [...core];
  if (extRows.size > 0) {
    groups.push({
      key: 'ext',
      title: 'ext:',
      description: GROUP_DESCRIPTIONS.ext,
      rows: [...extRows.values()].sort((a, b) => a.scope.localeCompare(b.scope)),
    });
  }
  return groups.sort((a, b) => a.title.localeCompare(b.title));
}

/** Every scope the matrix lists as a row of a group. */
export function knownScopes(groups: readonly ScopeGroup[]): Set<string> {
  return new Set(groups.flatMap((group) => group.rows.map((row) => row.scope)));
}

/** Strings on any role that no group lists: retired, renamed or unknown. Sorted, once each. */
export function strayScopes(held: readonly (readonly string[])[], known: Set<string>): string[] {
  return Array.from(new Set(held.flat().filter((scope) => !known.has(scope)))).sort();
}

/** Why a string on a row is not a known scope. */
export function strayScopeNote(scope: string): string {
  const canonical = SCOPE_ALIASES[scope];
  if (canonical) return `Old name of ${canonical}. Saving the role stores the new name.`;
  if (scope.startsWith('ext:'))
    return 'No installed extension registers it: it grants nothing here';
  return 'Not a scope this deployment knows: it grants nothing';
}

export interface CellRule {
  /** False when the role may not hold the scope: the save action refuses it. */
  allowed: boolean;
  /** Why it is not allowed, or what holding it means on this role. */
  note?: string;
  /** Holding it is allowed but probably not intended. */
  warning?: boolean;
}

/** A `site:` or `work:` scope about one site or work. */
export function isResourceScope(scope: string): boolean {
  return (
    (scope.startsWith('site:') || scope.startsWith('work:')) &&
    !ROOT_RESOURCE_SCOPES.includes(scope)
  );
}

/** What a cell means: whether `role` may hold `scope`, and what to tell the person editing it. */
export function cellRule(
  role: string,
  scope: string,
  opts: {
    /** The system roles that may hold `system:*`, from the server's own rule. */
    systemScopeRoles: readonly string[];
    /** `NOT_FOR_ADMIN_SCOPES`, from the server. */
    notForAdmin?: readonly string[];
  },
): CellRule {
  if (isRoleUnholdableScope(scope)) {
    return {
      allowed: false,
      note: scope.startsWith('machine:')
        ? 'No role holds it: carried by job and cron tokens only'
        : 'No role holds it: granted by owning a job',
    };
  }
  if (scope.startsWith('system:') && !opts.systemScopeRoles.includes(role)) {
    return {
      allowed: false,
      note: `Only ${opts.systemScopeRoles.join(' and ')} hold system scopes`,
    };
  }
  if (role === 'ANON' && isAnonUnholdableScope(scope)) {
    return { allowed: false, note: 'ANON never holds site or work scopes' };
  }
  if (isResourceScope(scope) && role !== 'ADMIN') {
    const kind = scope.startsWith('site:') ? 'site' : 'work';
    return {
      allowed: true,
      warning: true,
      note: `On ${role}, a grant on every ${kind} once checks run in scopes mode. Per-${kind} access belongs in ${kind} roles`,
    };
  }
  if (role === 'ADMIN' && opts.notForAdmin?.includes(scope)) {
    return { allowed: true, warning: true, note: 'Admins opt out of this feature' };
  }
  return { allowed: true };
}

/** `system:*` and the platform admin: adding one is called out in the review. */
export function isPrivilegedScope(scope: string): boolean {
  return scope.startsWith('system:') || scope === app.platform.admin;
}

/** What saving `after` over `before` adds and removes, with legacy names made canonical as the save does. */
export function diffScopes(
  before: readonly string[],
  after: readonly string[],
): { scopes: string[]; added: string[]; removed: string[] } {
  const saved = canonicalScopes([...after]);
  const beforeSet = new Set(before);
  const savedSet = new Set(saved);
  return {
    scopes: saved,
    added: saved.filter((scope) => !beforeSet.has(scope)).sort(),
    removed: before.filter((scope) => !savedSet.has(scope)).sort(),
  };
}
