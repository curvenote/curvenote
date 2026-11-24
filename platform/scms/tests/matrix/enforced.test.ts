/* eslint-disable import/no-extraneous-dependencies */
/**
 * The sweep's second set of expectations. A row's `enforced` is what it expects when
 * every `api.authzEnforce` helper is `scopes` (SCMS_TEST_AUTHZ_ENFORCE=scopes); the default run
 * reads only `status` and `location`, so it is unchanged.
 */
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { system } from '@curvenote/scms-core';
import { enforceRun, expectedOutcome } from './enforced';
import { isGroup, loadSuite, suiteFiles, type TestCase, type TestGroup } from './suites';

const DOI_SCOPES = [
  system.doi.overrideLock,
  system.doi.roles.manage,
  system.sites.doiPrefix.manage,
];

describe('enforceRun', () => {
  test('bypass unless every helper is scopes; a mix is mixed', () => {
    expect(enforceRun(undefined)).toBe('bypass');
    expect(enforceRun({})).toBe('bypass');
    expect(
      enforceRun({ api: { authzEnforce: { work: 'bypass', site: 'bypass', general: 'bypass' } } }),
    ).toBe('bypass');
    expect(
      enforceRun({ api: { authzEnforce: { work: 'scopes', site: 'scopes', general: 'scopes' } } }),
    ).toBe('scopes');
    expect(enforceRun({ api: { authzEnforce: { work: 'scopes' } } })).toBe('mixed');
  });
});

describe('expectedOutcome', () => {
  const row = { title: 'row', status: 200, enforced: { status: 302, location: '/app' } };

  test('the default run reads status and location only', () => {
    expect(expectedOutcome(row, 'bypass')).toEqual({ status: 200, location: undefined });
    expect(expectedOutcome({ title: 'r', location: '/x' }, 'bypass', 302)).toEqual({
      status: 302,
      location: '/x',
    });
  });

  test('the enforced run reads enforced where a row names it, else status', () => {
    expect(expectedOutcome(row, 'scopes')).toEqual({ status: 302, location: '/app' });
    expect(expectedOutcome({ title: 'r', status: 400 }, 'scopes')).toEqual({
      status: 400,
      location: undefined,
    });
  });

  test('a mixed run refuses a row that names enforced, and reads status for any other', () => {
    expect(() => expectedOutcome(row, 'mixed')).toThrow(/every api.authzEnforce helper/);
    expect(expectedOutcome({ title: 'r', status: 400 }, 'mixed').status).toBe(400);
  });
});

describe('enforced expectations in the suites', () => {
  const suites = suiteFiles().map(loadSuite);

  test('a row names enforced only as { status, location? }, never on a group or a file', () => {
    const problems: string[] = [];
    for (const { filename, data } of suites) {
      if ('enforced' in data) problems.push(`${filename}: on the file`);
      for (const c of data.cases) {
        const rows: TestCase[] = isGroup(c) ? ((c as TestGroup).cases ?? []) : [c as TestCase];
        if (isGroup(c) && 'enforced' in c) problems.push(`${filename} ${c.title}: on a group`);
        for (const tc of rows) {
          if (!tc.enforced) continue;
          const keys = Object.keys(tc.enforced).sort();
          if (typeof tc.enforced.status !== 'number')
            problems.push(`${filename} ${tc.title}: no status`);
          if (keys.some((key) => key !== 'status' && key !== 'location')) {
            problems.push(`${filename} ${tc.title}: ${keys.join(',')}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  test('app.admin-without-scope: each system: group but the DOI ones is refused on a row that asks its scope, and the DOI groups keep their status', () => {
    const suite = suites.find(({ filename }) => filename === 'app.admin-without-scope');
    expect(suite, 'app.admin-without-scope.yml').toBeTruthy();
    const problems: string[] = [];
    for (const c of suite!.data.cases) {
      const group = c as TestGroup;
      const [scope] = group.admin_scopes_without ?? [];
      const enforced = group.cases.filter((tc) => tc.enforced);
      if (DOI_SCOPES.includes(scope)) {
        if (enforced.length > 0) problems.push(`${scope}: a DOI group names enforced`);
        continue;
      }
      if (enforced.length === 0) problems.push(`${scope}: no row is refused in the enforced run`);
      for (const tc of enforced) {
        const { status, location } = tc.enforced!;
        if (status === tc.status) problems.push(`${tc.title}: enforced equals status`);
        if (status !== 403 && status !== 302) problems.push(`${tc.title}: refused with ${status}`);
        if (status === 302 && location !== '/app')
          problems.push(`${tc.title}: redirect to ${location}`);
        if (!tc.title?.includes(scope)) problems.push(`${tc.title}: not about ${scope}`);
      }
    }
    expect(problems).toEqual([]);
    expect(path.basename(suite!.file)).toBe('app.admin-without-scope.yml');
  });
});
