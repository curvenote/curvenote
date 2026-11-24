/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { SCOPE_ALIASES, app, job, site, system, work } from '@curvenote/scms-core';
import {
  cellRule,
  diffScopes,
  isPrivilegedScope,
  knownScopes,
  scopeGroups,
  strayScopeNote,
  strayScopes,
} from './scopeMatrix';

// An old name and its canonical one, taken from the alias table so no extension is named
const [alias, canonical] = Object.entries(SCOPE_ALIASES)[0];
const rules = { systemScopeRoles: ['ADMIN', 'SYSTEM_SERVICE'] };

const extensions = [
  { id: 'test-ext', scopes: ['ext:test:read', 'ext:test:admin'] },
  { id: 'other-ext', scopes: ['ext:other:feature', 'ext:test:read'] },
];

describe('scopeGroups: the matrix row groups', () => {
  it('lists the groups in alphabetical order of their titles', () => {
    const titles = scopeGroups(extensions).map((group) => group.title);
    expect(titles).toEqual(['app:', 'ext:', 'job:', 'machine:', 'site:', 'system:', 'work:']);
  });

  it('lists every site and work scope, including the ones about one site or work', () => {
    const known = knownScopes(scopeGroups([]));
    expect(known.has(site.submissions.read)).toBe(true);
    expect(known.has(work.id.checks.dispatch)).toBe(true);
    expect(known.has(site.create)).toBe(true);
  });

  it('puts each extension scope in the ext: group once, under the first extension that registers it', () => {
    const ext = scopeGroups(extensions).find((group) => group.key === 'ext');
    expect(ext?.rows).toEqual([
      { scope: 'ext:other:feature', extension: 'other-ext' },
      { scope: 'ext:test:admin', extension: 'test-ext' },
      { scope: 'ext:test:read', extension: 'test-ext' },
    ]);
  });

  it('leaves the ext: group out when no extension registers a scope', () => {
    expect(scopeGroups([]).map((group) => group.key)).not.toContain('ext');
  });
});

describe('strayScopes: strings on a role that the matrix does not list', () => {
  const known = knownScopes(scopeGroups(extensions));

  it('returns retired, renamed and unregistered strings, sorted and once each', () => {
    expect(
      strayScopes(
        [
          [system.admin, 'app:works:checks:dispatch', alias],
          [alias, 'ext:gone:feature', work.list],
        ],
        known,
      ),
    ).toEqual(['app:works:checks:dispatch', 'ext:gone:feature', alias].sort());
  });

  it('explains an old alias, an unregistered extension scope and an unknown string', () => {
    expect(strayScopeNote(alias)).toContain(canonical);
    expect(strayScopeNote('ext:gone:feature')).toContain('No installed extension');
    expect(strayScopeNote('app:works:checks:dispatch')).toContain('Not a scope');
  });
});

describe('cellRule: what a cell allows (the save action refuses the same)', () => {
  it('allows no role machine:, job:read or job:update', () => {
    for (const role of ['ADMIN', 'USER', 'SYSTEM_SERVICE']) {
      expect(cellRule(role, 'machine:uploads:stage', rules).allowed).toBe(false);
      expect(cellRule(role, job.read, rules).allowed).toBe(false);
      expect(cellRule(role, job.update, rules).allowed).toBe(false);
    }
    expect(cellRule('USER', job.create.cliCheck, rules).allowed).toBe(true);
  });

  it('allows system scopes only on ADMIN and SYSTEM_SERVICE', () => {
    expect(cellRule('ADMIN', system.admin, rules).allowed).toBe(true);
    expect(cellRule('SYSTEM_SERVICE', system.admin, rules).allowed).toBe(true);
    expect(cellRule('USER', system.admin, rules).allowed).toBe(false);
    expect(cellRule('SERVICE', system.users.read, rules).allowed).toBe(false);
  });

  it('allows ANON no site or work scope, root ones included', () => {
    expect(cellRule('ANON', site.read, rules).allowed).toBe(false);
    expect(cellRule('ANON', work.list, rules).allowed).toBe(false);
    expect(cellRule('ANON', app.help.request, rules).allowed).toBe(true);
  });

  it('warns that a scope about one site or work reaches every one on a role other than ADMIN', () => {
    expect(cellRule('USER', site.submissions.read, rules)).toMatchObject({
      allowed: true,
      warning: true,
    });
    expect(cellRule('ADMIN', site.submissions.read, rules)).toEqual({ allowed: true });
    expect(cellRule('USER', work.create, rules)).toEqual({ allowed: true });
  });

  it('marks a scope admins opt out of on ADMIN', () => {
    const notForAdmin = [app.works.metadataExtract];
    const opts = { ...rules, notForAdmin };
    expect(cellRule('ADMIN', app.works.metadataExtract, opts)).toMatchObject({
      allowed: true,
      warning: true,
    });
    expect(cellRule('USER', app.works.metadataExtract, opts)).toEqual({
      allowed: true,
    });
  });
});

describe('isPrivilegedScope', () => {
  it('is true for system scopes and the platform admin only', () => {
    expect(isPrivilegedScope(system.cron.manage)).toBe(true);
    expect(isPrivilegedScope(app.platform.admin)).toBe(true);
    expect(isPrivilegedScope(app.works.export)).toBe(false);
  });
});

describe('diffScopes: what a save adds and removes', () => {
  it('lists added and removed scopes, sorted', () => {
    expect(diffScopes([work.list, app.help.request], [work.create, work.list])).toEqual({
      scopes: [work.create, work.list],
      added: [work.create],
      removed: [app.help.request],
    });
  });

  it('stores an old alias under its new name, as the save action does', () => {
    expect(diffScopes([alias], [alias])).toEqual({
      scopes: [canonical],
      added: [canonical],
      removed: [alias],
    });
  });
});
