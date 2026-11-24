/* eslint-disable import/no-extraneous-dependencies */
/**
 * The ADMIN role's scopes are an explicit list (`ADMIN_SYSTEM_SCOPES` in
 * `src/backend/adminScopes.ts`), each an `all` grant, with no wildcard or prefix evaluated at check
 * time. A registered scope is in that list, or in the short list of scopes not for admins
 * (`NOT_FOR_ADMIN_SCOPES`, `NOT_FOR_ADMIN_PREFIXES`), never both; so a new scope reaches ADMIN only
 * when someone adds it to the list.
 *
 * Here the core half: the core scope tree, the alias targets, the `ignoreSystemAdmin` call sites.
 * Extension scopes are checked per extension directory by the platform guard
 * `platform/scms/tests/guards/admin-scopes.test.ts`, which loads each present extension.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';
import {
  ROLE_UNHOLDABLE_SCOPES,
  SCOPE_ALIASES,
  flattenScopeTree,
  isRoleUnholdableScope,
  scopes,
  type ScopeTree,
} from '@curvenote/scms-core/server';
import {
  ADMIN_ONLY_SCOPES,
  ADMIN_SYSTEM_SCOPES,
  CORE_ADMIN_SCOPES,
  EXTENSION_ADMIN_SCOPES,
  NOT_FOR_ADMIN_PREFIXES,
  NOT_FOR_ADMIN_SCOPES,
  TOKEN_ONLY_PREFIXES,
} from '../../src/backend/adminScopes.js';
import { SCOPE_FORMAT_REGEX } from '../../src/backend/roles.server.js';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

/** The scopes core registers: every leaf of the core tree, and every alias target. */
const CORE_REGISTERED = new Set<string>([
  ...flattenScopeTree(scopes),
  ...Object.values(SCOPE_ALIASES),
]);

const EXTENSION_LISTED = Object.values(EXTENSION_ADMIN_SCOPES).flat();

const inAdminList = (scope: string) => ADMIN_SYSTEM_SCOPES.includes(scope);
const notForAdmins = (scope: string) =>
  Object.prototype.hasOwnProperty.call(NOT_FOR_ADMIN_SCOPES, scope) ||
  NOT_FOR_ADMIN_PREFIXES.some((prefix) => scope.startsWith(prefix));

/** Source files, outside tests, under a directory of `curvenote/`. */
function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (['node_modules', 'dist', 'build', '_build', 'tests', '__tests__'].includes(name)) {
        return [];
      }
      return sourceFiles(full);
    }
    if (!/\.(m?[jt]sx?)$/.test(name) || /\.(test|spec)\.[jt]sx?$/.test(name)) return [];
    return [full];
  });
}

/** The value a property chain such as `scopes.app.works.metadataExtract` names in the core tree. */
function scopeOf(expression: ts.Expression): string | undefined {
  const chain: string[] = [];
  let node: ts.Expression = expression;
  while (ts.isPropertyAccessExpression(node)) {
    chain.unshift(node.name.text);
    node = node.expression;
  }
  if (!ts.isIdentifier(node)) return undefined;
  chain.unshift(node.text);
  if (chain[0] === 'scopes') chain.shift();
  let value: string | ScopeTree | undefined = scopes as ScopeTree;
  for (const key of chain) {
    if (!value || typeof value === 'string') return undefined;
    value = value[key];
  }
  return typeof value === 'string' ? value : undefined;
}

/** Each scope checked with `ignoreSystemAdmin: true`, with the file it is checked in. */
function ignoreSystemAdminChecks(): { scope: string | undefined; file: string }[] {
  const found: { scope: string | undefined; file: string }[] = [];
  const files = ['packages', 'platform', 'ee', 'extensions'].flatMap((dir) =>
    sourceFiles(path.join(CURVENOTE_ROOT, dir)),
  );
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    if (!text.includes('ignoreSystemAdmin')) continue;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const walk = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const ignores = node.arguments.some(
          (arg) =>
            ts.isObjectLiteralExpression(arg) &&
            arg.properties.some(
              (p) =>
                ts.isPropertyAssignment(p) &&
                ts.isIdentifier(p.name) &&
                p.name.text === 'ignoreSystemAdmin' &&
                p.initializer.kind === ts.SyntaxKind.TrueKeyword,
            ),
        );
        if (ignores) {
          const scope = node.arguments.map(scopeOf).find((s) => s !== undefined);
          found.push({ scope, file: path.relative(CURVENOTE_ROOT, file) });
        }
      }
      ts.forEachChild(node, walk);
    };
    walk(source);
  }
  return found;
}

describe('the ADMIN scope list', () => {
  test('every registered scope is in ADMIN_SYSTEM_SCOPES or NOT_FOR_ADMIN_SCOPES or under NOT_FOR_ADMIN_PREFIXES, never two', () => {
    const problems: string[] = [];
    for (const scope of CORE_REGISTERED) {
      const where = [
        inAdminList(scope) && 'ADMIN_SYSTEM_SCOPES',
        Object.prototype.hasOwnProperty.call(NOT_FOR_ADMIN_SCOPES, scope) && 'NOT_FOR_ADMIN_SCOPES',
        NOT_FOR_ADMIN_PREFIXES.some((prefix) => scope.startsWith(prefix)) &&
          'NOT_FOR_ADMIN_PREFIXES',
      ].filter(Boolean);
      if (where.length === 0) {
        problems.push(
          `${scope}: add it to CORE_ADMIN_SCOPES or NOT_FOR_ADMIN_SCOPES, and to a role-scope migration`,
        );
      } else if (where.length > 1) {
        problems.push(`${scope} is in ${where.join(' and ')}: it belongs in exactly one`);
      }
    }
    expect(problems).toEqual([]);
  });

  test('every CORE_ADMIN_SCOPES entry is a core scope; every NOT_FOR_ADMIN_SCOPES entry is registered', () => {
    const core = new Set(flattenScopeTree(scopes));
    expect(CORE_ADMIN_SCOPES.filter((scope) => !core.has(scope))).toEqual([]);
    expect(
      Object.keys(NOT_FOR_ADMIN_SCOPES).filter((scope) => !CORE_REGISTERED.has(scope)),
    ).toEqual([]);
  });

  test('ADMIN_SYSTEM_SCOPES is the core list then the extension groups, sorted, unique, and has 135 entries', () => {
    expect([...ADMIN_SYSTEM_SCOPES]).toEqual([...ADMIN_SYSTEM_SCOPES].sort());
    expect(new Set(ADMIN_SYSTEM_SCOPES).size).toBe(ADMIN_SYSTEM_SCOPES.length);
    expect([...ADMIN_SYSTEM_SCOPES]).toEqual(
      Array.from(new Set([...CORE_ADMIN_SCOPES, ...EXTENSION_LISTED])).sort(),
    );
    // 130 core (system 27, site 55, work 17, app 30, job 1) and 5 extension scopes. The count is
    // pinned so a change is seen in review.
    expect(CORE_ADMIN_SCOPES).toHaveLength(130);
    expect(EXTENSION_LISTED).toHaveLength(5);
    expect(ADMIN_SYSTEM_SCOPES).toHaveLength(135);
  });

  test('the core list holds no ext: scope, and every extension group only ext: scopes', () => {
    expect(CORE_ADMIN_SCOPES.filter((scope) => scope.startsWith('ext:'))).toEqual([]);
    for (const [dir, list] of Object.entries(EXTENSION_ADMIN_SCOPES)) {
      expect(list.length, dir).toBeGreaterThan(0);
      expect(
        list.filter((scope) => !scope.startsWith('ext:')),
        dir,
      ).toEqual([]);
    }
  });

  test('ADMIN_ONLY_SCOPES is a subset of ADMIN_SYSTEM_SCOPES', () => {
    expect(Object.keys(ADMIN_ONLY_SCOPES).filter((scope) => !inAdminList(scope))).toEqual([]);
  });

  test('no wildcard or prefix entry in ADMIN_SYSTEM_SCOPES: each matches the scope format', () => {
    const bad = ADMIN_SYSTEM_SCOPES.filter(
      (scope) => scope.includes('*') || scope.endsWith(':') || !SCOPE_FORMAT_REGEX.test(scope),
    );
    expect(bad).toEqual([]);
  });

  test('ADMIN_SYSTEM_SCOPES holds no legacy alias name', () => {
    expect(ADMIN_SYSTEM_SCOPES.filter((scope) => scope in SCOPE_ALIASES)).toEqual([]);
  });

  test('every ADMIN_SYSTEM_SCOPES entry may be held by a role (the role readers drop the others)', () => {
    expect(ADMIN_SYSTEM_SCOPES.filter((scope) => isRoleUnholdableScope(scope))).toEqual([]);
  });

  test('the role-unholdable worker scopes are not for admins: job:read and job:update by name, machine: by prefix', () => {
    for (const scope of ROLE_UNHOLDABLE_SCOPES) expect(notForAdmins(scope), scope).toBe(true);
    expect([...NOT_FOR_ADMIN_PREFIXES].sort()).toEqual([...TOKEN_ONLY_PREFIXES].sort());
    for (const scope of flattenScopeTree(scopes.machine)) {
      expect(notForAdmins(scope), scope).toBe(true);
    }
  });

  test('every NOT_FOR_ADMIN_SCOPES entry says why', () => {
    for (const [scope, why] of Object.entries(NOT_FOR_ADMIN_SCOPES)) {
      expect(why.length, scope).toBeGreaterThan(20);
    }
  });

  test('every scope checked with ignoreSystemAdmin is not for admins, and every non-worker entry is checked that way', () => {
    const checks = ignoreSystemAdminChecks();
    expect(checks.length).toBeGreaterThan(0);
    expect(checks.filter(({ scope }) => scope === undefined)).toEqual([]);
    // trackEvent's app:analytics:exclude is an ADMIN scope checked without the
    // bypass, so the service account (system:admin only) is not left out
    const withoutBypass = new Set([scopes.app.analytics.exclude]);
    expect(
      checks.filter(({ scope }) => !notForAdmins(scope!) && !withoutBypass.has(scope!)),
    ).toEqual([]);
    const checked = new Set(checks.map(({ scope }) => scope));
    const optOuts = Object.keys(NOT_FOR_ADMIN_SCOPES).filter(
      (scope) => !isRoleUnholdableScope(scope),
    );
    expect(optOuts.filter((scope) => !checked.has(scope))).toEqual([]);
  });

  test('the explicit list grants nothing an admin lacks today: every entry was reached through the bypass', () => {
    // Each entry is a registered scope that is not role-unholdable and not an opt-out, so today's
    // bypass answers true for it; no scope outside the registered ones is listed.
    const registeredOrExtension = new Set([...CORE_REGISTERED, ...EXTENSION_LISTED]);
    expect(ADMIN_SYSTEM_SCOPES.filter((scope) => !registeredOrExtension.has(scope))).toEqual([]);
    expect(ADMIN_SYSTEM_SCOPES.filter((scope) => notForAdmins(scope))).toEqual([]);
  });
});
