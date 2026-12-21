/* eslint-disable import/no-extraneous-dependencies */
/**
 * Who holds each core scope.
 *
 * Every leaf of the core scope tree is held by a built-in role (a system role's code default, a
 * site role or a work role), or is in exactly one of the lists in `src/backend/adminScopes.ts`:
 * reached today only through the system admin bypass (`ADMIN_ONLY_SCOPES`), granted only by custom
 * roles (`CUSTOM_ROLE_SCOPES`), granted on one resource by owning it (`RESOURCE_GRANT_SCOPES`), or
 * carried only by tokens (`TOKEN_ONLY_PREFIXES`). A new scope cannot be added without deciding
 * which, and the ADMIN list is built from these lists.
 *
 * `job:read`, `job:update` and any `machine:*` scope are held by no role by design: an owner holds
 * the first two on one job, and tokens carry the last.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { SiteRole, SystemRole, WorkRole } from '@curvenote/scms-db';
import {
  ROLE_UNHOLDABLE_SCOPES,
  ROLE_UNHOLDABLE_SCOPE_PREFIXES,
  flattenScopeTree,
  isRoleUnholdableScope,
  job,
  scopes,
  type ScopeTree,
} from '@curvenote/scms-core/server';
import {
  ADMIN_ONLY_SCOPES,
  CUSTOM_ROLE_SCOPES,
  RESOURCE_GRANT_SCOPES,
  TOKEN_ONLY_PREFIXES,
} from '../../src/backend/adminScopes.js';
import {
  DEFAULT_SYSTEM_ROLE_SCOPES,
  getSiteRoleScopes,
  getWorkRoleScopes,
} from '../../src/backend/roles.server.js';
import { FEATURE_FLAG_ROLES } from '../../../../prisma/feature-flag-roles.mts';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

/**
 * Every scope a built-in role holds: system role code defaults, site roles, work roles. ADMIN's
 * default is left out: it is `ADMIN_SYSTEM_SCOPES`, built from these lists, so it holds every
 * scope here but the ones not for admins (`adminScopes.test.ts` guards that list).
 */
const DEFAULT_ROLE_SCOPES = new Set<string>([
  ...Object.values(SystemRole)
    .filter((role) => role !== SystemRole.ADMIN)
    .flatMap((role) => DEFAULT_SYSTEM_ROLE_SCOPES[role]),
  ...Object.values(SiteRole).flatMap((role) => getSiteRoleScopes(role)),
  ...Object.values(WorkRole).flatMap((role) => getWorkRoleScopes(role)),
]);

/** A default role holds `app:works:create-draft` (SERVICE), yet only ADMIN reaches it otherwise. */
const IN_A_DEFAULT_ROLE_AND_ADMIN_ONLY = new Set([scopes.app.works.createDraft]);

const LISTS: Record<string, (scope: string) => boolean> = {
  ADMIN_ONLY_SCOPES: (scope) => Object.prototype.hasOwnProperty.call(ADMIN_ONLY_SCOPES, scope),
  CUSTOM_ROLE_SCOPES: (scope) => CUSTOM_ROLE_SCOPES.includes(scope),
  RESOURCE_GRANT_SCOPES: (scope) => RESOURCE_GRANT_SCOPES.includes(scope),
  TOKEN_ONLY_PREFIXES: (scope) => TOKEN_ONLY_PREFIXES.some((prefix) => scope.startsWith(prefix)),
};

function listsHolding(scope: string): string[] {
  return Object.entries(LISTS)
    .filter(([, has]) => has(scope))
    .map(([name]) => name);
}

/** The dotted path of each leaf in the core tree, e.g. 'site:users:create' → ['site', 'users', 'create']. */
function leafPaths(tree: ScopeTree, prefix: string[] = []): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === 'string') out.set(value, [...prefix, key]);
    else for (const [scope, p] of leafPaths(value, [...prefix, key])) out.set(scope, p);
  }
  return out;
}

/** Source files, outside tests, under the given directories of `curvenote/`. */
function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (
        ['node_modules', 'dist', 'build', '_build', 'generated', 'tests', '__tests__'].includes(
          name,
        )
      ) {
        return [];
      }
      return sourceFiles(full);
    }
    if (!/\.(m?[jt]sx?)$/.test(name) || /\.(test|spec)\.[jt]sx?$/.test(name)) return [];
    return [full];
  });
}

/** Source text with block comments and line comments (at a line start or after a space) removed. */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

describe('who holds each core scope', () => {
  test('every leaf of flattenScopeTree(scopes) is in a default system, site or work role, or in exactly one of ADMIN_ONLY_SCOPES, CUSTOM_ROLE_SCOPES, RESOURCE_GRANT_SCOPES, TOKEN_ONLY_PREFIXES', () => {
    const problems: string[] = [];
    for (const scope of flattenScopeTree(scopes)) {
      const lists = listsHolding(scope);
      if (DEFAULT_ROLE_SCOPES.has(scope) && !IN_A_DEFAULT_ROLE_AND_ADMIN_ONLY.has(scope)) continue;
      if (lists.length === 1) continue;
      problems.push(
        lists.length === 0
          ? `${scope} is held by no default role and is in none of ${Object.keys(LISTS).join(', ')}: add it to a default role (system, site or work) or to one of those lists`
          : `${scope} is in ${lists.join(' and ')}: it belongs in exactly one`,
      );
    }
    expect(problems).toEqual([]);
  });

  test('no scope in those lists is also in a default role (except app:works:create-draft, held by SERVICE)', () => {
    const listed = [
      ...Object.keys(ADMIN_ONLY_SCOPES),
      ...CUSTOM_ROLE_SCOPES,
      ...RESOURCE_GRANT_SCOPES,
    ];
    const inDefault = listed.filter(
      (scope) => DEFAULT_ROLE_SCOPES.has(scope) && !IN_A_DEFAULT_ROLE_AND_ADMIN_ONLY.has(scope),
    );
    const prefixed = [...DEFAULT_ROLE_SCOPES].filter((scope) =>
      TOKEN_ONLY_PREFIXES.some((prefix) => scope.startsWith(prefix)),
    );
    expect([...inDefault, ...prefixed]).toEqual([]);
    for (const scope of IN_A_DEFAULT_ROLE_AND_ADMIN_ONLY) {
      expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.SERVICE]).toContain(scope);
    }
  });

  test('job:read, job:update and every machine: scope are held by no default role, by design', () => {
    const byDesign = [...DEFAULT_ROLE_SCOPES].filter(
      (scope) => scope === job.read || scope === job.update || scope.startsWith('machine:'),
    );
    expect(byDesign).toEqual([]);
    expect(RESOURCE_GRANT_SCOPES).toEqual(expect.arrayContaining([job.read, job.update]));
    expect(TOKEN_ONLY_PREFIXES).toContain('machine:');
  });

  test('the scopes held by no role by design are exactly the role-unholdable ones', () => {
    expect([...RESOURCE_GRANT_SCOPES].sort()).toEqual([...ROLE_UNHOLDABLE_SCOPES].sort());
    expect([...TOKEN_ONLY_PREFIXES].sort()).toEqual([...ROLE_UNHOLDABLE_SCOPE_PREFIXES].sort());
    const roleHeld = [
      ...DEFAULT_ROLE_SCOPES,
      ...Object.keys(ADMIN_ONLY_SCOPES),
      ...CUSTOM_ROLE_SCOPES,
    ];
    expect(roleHeld.filter((scope) => isRoleUnholdableScope(scope))).toEqual([]);
  });

  test('job:create:cli-check is held by a default role and stays role-holdable', () => {
    expect(DEFAULT_ROLE_SCOPES.has(job.create.cliCheck)).toBe(true);
    expect(isRoleUnholdableScope(job.create.cliCheck)).toBe(false);
  });

  test("every CUSTOM_ROLE_SCOPES entry is in a seeded custom role (FEATURE_FLAG_ROLES and the seed's platform-admin)", () => {
    const seed = readFileSync(path.join(CURVENOTE_ROOT, 'prisma/seed.mts'), 'utf8');
    const platformAdmin = /name:\s*'platform-admin',[\s\S]*?scopes:\s*\[([^\]]*)\]/.exec(seed);
    expect(platformAdmin, "the seed's platform-admin role").not.toBeNull();
    const platformAdminScopes = [...platformAdmin![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const seeded = new Set<string>([
      ...FEATURE_FLAG_ROLES.flatMap((role) => [...role.scopes]),
      ...platformAdminScopes,
    ]);
    expect(CUSTOM_ROLE_SCOPES.filter((scope) => !seeded.has(scope))).toEqual([]);
  });

  test('every system scope but system:admin, and app:editor:feature, is in ADMIN_ONLY_SCOPES and held by no default role', () => {
    const granular = flattenScopeTree(scopes.system).filter(
      (scope) => scope !== scopes.system.admin,
    );
    expect(granular).toHaveLength(29);
    for (const scope of [...granular, scopes.app.editor.feature]) {
      expect(Object.prototype.hasOwnProperty.call(ADMIN_ONLY_SCOPES, scope), scope).toBe(true);
      expect(DEFAULT_ROLE_SCOPES.has(scope), scope).toBe(false);
    }
  });

  // Walks every source file in the repository: seconds on a busy CI runner, hence the timeout.
  test('every ADMIN_ONLY_SCOPES entry marked unused is checked nowhere', () => {
    const paths = leafPaths(scopes);
    const unused = Object.entries(ADMIN_ONLY_SCOPES)
      .filter(([, where]) => where === 'unused')
      .map(([scope]) => scope);
    expect(unused.length).toBeGreaterThan(0);
    // Read each file once: the search below runs once per scope.
    const files = ['packages', 'platform', 'ee', 'extensions']
      .flatMap((dir) => sourceFiles(path.join(CURVENOTE_ROOT, dir)))
      // where the scopes are defined and listed, not checked
      .filter((file) => !/packages\/scms-core\/src\/scopes\.ts$/.test(file))
      .filter((file) => !/packages\/scms-server\/src\/backend\/adminScopes\.ts$/.test(file))
      .map((file) => ({ file, text: withoutComments(readFileSync(file, 'utf8')) }));
    const found: string[] = [];
    for (const scope of unused) {
      const p = paths.get(scope);
      expect(p, `${scope} is a core scope`).toBeDefined();
      // the constant's last two segments (e.g. `users.create`), or the string itself in quotes
      const tail = p!.slice(-2).join('\\.');
      const pattern = new RegExp(`\\b${tail}\\b|['"\`]${scope}['"\`]`);
      for (const { file, text } of files) {
        if (pattern.test(text)) {
          found.push(`${scope}: ${path.relative(CURVENOTE_ROOT, file)}`);
        }
      }
    }
    expect(found).toEqual([]);
  }, 30_000);
});
