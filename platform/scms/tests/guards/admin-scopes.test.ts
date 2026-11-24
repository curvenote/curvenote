/* eslint-disable import/no-extraneous-dependencies */
/**
 * The extension half of the ADMIN list guard (the core half is scms-server's
 * tests/authz/adminScopes.test.ts). Core cannot import an extension's scope constants, so the ADMIN
 * list holds extension scopes as literal strings grouped by extension directory
 * (`EXTENSION_ADMIN_SCOPES`, read from a data file beside `adminScopes.ts`).
 *
 * For every extension directory that is checked out, each scope its packages register through
 * `getScopes` is in its group (or not for admins), and each scope in its group is one its packages
 * register. A group whose directory is absent (a private submodule in CI) is skipped; a directory
 * that registers scopes has a group. No extension is named here.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';
import { flattenScopeTree, type ScopeTree } from '@curvenote/scms-core';
import {
  ADMIN_SYSTEM_SCOPES,
  EXTENSION_ADMIN_SCOPES,
  NOT_FOR_ADMIN_PREFIXES,
  NOT_FOR_ADMIN_SCOPES,
} from '@curvenote/scms-server';
import { CURVENOTE_DIR, expand } from './routeSources';

/** `extensions/<dir>/packages/<package>` with a `src/server.ts`; absent extensions are skipped. */
const PACKAGE_DIRS = expand('extensions/*/packages/*').filter((dir) =>
  existsSync(path.join(CURVENOTE_DIR, dir, 'src/server.ts')),
);

/** The scopes each checked-out extension directory registers, by directory name. */
const registeredByDir = new Map<string, Set<string>>();

beforeAll(async () => {
  for (const dir of PACKAGE_DIRS) {
    const mod = await import(pathToFileURL(path.join(CURVENOTE_DIR, dir, 'src/server.ts')).href);
    const tree: ScopeTree | undefined = mod.extension?.getScopes?.();
    const extensionDir = dir.split('/')[1];
    const set = registeredByDir.get(extensionDir) ?? new Set<string>();
    for (const scope of tree ? flattenScopeTree(tree) : []) set.add(scope);
    registeredByDir.set(extensionDir, set);
  }
}, 120_000);

const notForAdmins = (scope: string) =>
  Object.prototype.hasOwnProperty.call(NOT_FOR_ADMIN_SCOPES, scope) ||
  NOT_FOR_ADMIN_PREFIXES.some((prefix) => scope.startsWith(prefix));

/**
 * What the guard reports, for the given groups and the scopes each present directory registers. A
 * directory missing from `registered` is not checked out, so its group is skipped.
 */
function problemsOf(
  groups: Readonly<Record<string, readonly string[]>>,
  registered: ReadonlyMap<string, ReadonlySet<string>>,
  isNotForAdmins: (scope: string) => boolean,
): string[] {
  const problems: string[] = [];
  for (const [dir, scopes] of registered) {
    const group = groups[dir] ?? [];
    for (const scope of scopes) {
      if (group.includes(scope) || isNotForAdmins(scope)) continue;
      problems.push(
        `${scope} (extensions/${dir}) is in no ADMIN group: add it to extensionAdminScopes.json, and to a role-scope migration`,
      );
    }
  }
  for (const [dir, group] of Object.entries(groups)) {
    const scopes = registered.get(dir);
    if (!scopes) continue; // not checked out
    for (const scope of group) {
      if (!scopes.has(scope))
        problems.push(`${scope} is listed for extensions/${dir}, which does not register it`);
    }
  }
  return problems;
}

describe('extension scopes in the ADMIN list', () => {
  test('every scope a checked-out extension registers is in its directory group, and every group entry is registered by its directory', () => {
    expect(problemsOf(EXTENSION_ADMIN_SCOPES, registeredByDir, notForAdmins)).toEqual([]);
  });

  test('every group entry is in ADMIN_SYSTEM_SCOPES', () => {
    const listed = Object.values(EXTENSION_ADMIN_SCOPES).flat();
    expect(listed.filter((scope) => !ADMIN_SYSTEM_SCOPES.includes(scope))).toEqual([]);
  });

  test('the guard skips a group whose directory is absent, and still checks the present ones', () => {
    const groups = { 'present-ext': ['ext:present:read'], 'absent-ext': ['ext:absent:read'] };
    expect(
      problemsOf(groups, new Map([['present-ext', new Set(['ext:present:read'])]]), () => false),
    ).toEqual([]);
    expect(
      problemsOf(
        groups,
        new Map([['present-ext', new Set(['ext:present:read', 'ext:present:write'])]]),
        () => false,
      ),
    ).toHaveLength(1);
    expect(problemsOf(groups, new Map([['present-ext', new Set()]]), () => false)).toHaveLength(1);
  });
});
