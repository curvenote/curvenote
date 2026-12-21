/* eslint-disable import/no-extraneous-dependencies */
/**
 * The sweep's group-level key `admin_scopes_without`. System scopes
 * come from the one shared ADMIN `SystemRoleScope` row, so "an admin without one scope" is made by
 * rewriting that row for the group and restoring it after: exactly as it was, or deleting it if
 * there was none. The sweep's groups run one after another in one file.
 */
import { describe, expect, test } from 'vitest';
import { flattenScopeTree, system } from '@curvenote/scms-core';
import { ADMIN_SYSTEM_SCOPES } from '@curvenote/scms-server';
import {
  adminScopesWithoutProblems,
  withoutAdminScopes,
  type AdminRoleScopeRow,
  type AdminRoleScopeStore,
} from './adminScopesWithout';
import { loadSuite, suiteFiles, isGroup } from './suites';

function memoryStore(initial: AdminRoleScopeRow | null) {
  let row = initial ? { ...initial, scopes: [...initial.scopes] } : null;
  const calls: string[] = [];
  const store: AdminRoleScopeStore = {
    read: async () => (row ? { ...row, scopes: [...row.scopes] } : null),
    write: async (next) => {
      calls.push('write');
      row = { ...next, scopes: [...next.scopes] };
    },
    remove: async () => {
      calls.push('remove');
      row = null;
    },
  };
  return { store, calls, current: () => row };
}

const ROW: AdminRoleScopeRow = {
  scopes: ['app:test:custom', system.admin, system.jobs.read, system.users.read],
  date_created: '2026-01-01T00:00:00.000Z',
  date_modified: '2026-01-02T00:00:00.000Z',
};

describe('admin_scopes_without', () => {
  test('writes the ADMIN row minus the scopes, then restores it exactly', async () => {
    const { store, current } = memoryStore(ROW);
    const restore = await withoutAdminScopes(store, [system.jobs.read], ADMIN_SYSTEM_SCOPES);
    expect(current()?.scopes).toEqual(['app:test:custom', system.admin, system.users.read]);
    await restore();
    expect(current()).toEqual(ROW);
  });

  test('with no ADMIN row it starts from the code default, and deletes the row after', async () => {
    const { store, current, calls } = memoryStore(null);
    const restore = await withoutAdminScopes(store, [system.jobs.read], ADMIN_SYSTEM_SCOPES);
    expect(current()?.scopes).toEqual(ADMIN_SYSTEM_SCOPES.filter((s) => s !== system.jobs.read));
    await restore();
    expect(current()).toBeNull();
    expect(calls[calls.length - 1]).toBe('remove');
  });

  test('refuses system:admin (the System area gate: every answer would change) and an unknown scope', () => {
    expect(adminScopesWithoutProblems([system.admin])).toEqual([
      expect.stringContaining(system.admin),
    ]);
    expect(adminScopesWithoutProblems(['system:not-a-scope'])).toEqual([
      expect.stringContaining('system:not-a-scope'),
    ]);
    expect(adminScopesWithoutProblems([system.jobs.read])).toEqual([]);
  });

  test('app.admin-without-scope has one ADMIN group per system: scope but system:admin, each without exactly that scope', () => {
    const [file] = suiteFiles({ only: ['app.admin-without-scope'] });
    expect(file).toBeDefined();
    const { data } = loadSuite(file);
    expect(data.system_role).toBe('ADMIN');
    const groups = data.cases.filter(isGroup);
    const without = groups.map((g) => g.admin_scopes_without ?? []);
    for (const list of without) {
      expect(list).toHaveLength(1);
      expect(adminScopesWithoutProblems(list)).toEqual([]);
    }
    const wanted = flattenScopeTree(system).filter((scope) => scope !== system.admin);
    expect(wanted).toHaveLength(29);
    expect(without.map(([scope]) => scope).sort()).toEqual([...wanted].sort());
    // each group sends the screen's GET and one POST; a screen with no action sends only its GET
    const loaderOnly: string[] = [system.migrate.run];
    for (const group of groups) {
      const [scope] = group.admin_scopes_without ?? [];
      expect(group.cases.map((c) => c.method ?? 'GET').sort(), group.title).toEqual(
        loaderOnly.includes(scope) ? ['GET'] : ['GET', 'POST'],
      );
    }
  });

  test('no other suite uses admin_scopes_without', () => {
    const users = suiteFiles()
      .map(loadSuite)
      .filter(({ filename }) => filename !== 'app.admin-without-scope')
      .filter(({ data }) => data.cases.some((c) => isGroup(c) && c.admin_scopes_without));
    expect(users.map(({ filename }) => filename)).toEqual([]);
  });
});
