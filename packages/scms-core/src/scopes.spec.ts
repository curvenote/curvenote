// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import {
  SCOPE_ALIASES,
  app,
  canonicalScope,
  canonicalScopes,
  clientCheckSiteScopes,
  clientGetUserSiteNames,
  clientHasScope,
  flattenScopeTree,
  isRoleUnholdableScope,
  job,
  machine,
  scopes,
  system,
} from './scopes.js';

// Mock for system.admin constant
describe('clientGetUserSiteNames', () => {
  it('should return site names where the user has at least read access', () => {
    const userScopes = [
      'site:read:agrogeo',
      'site:update:agrogeo',
      'site:read:agu',
      'site:update:agu',
    ];
    expect(clientGetUserSiteNames(userScopes)).toEqual(['agrogeo', 'agu']);
  });

  it('should handle an empty userScopes array', () => {
    const userScopes: string[] = [];
    expect(clientGetUserSiteNames(userScopes)).toBeNull();
  });

  it('should handle scopes without read access', () => {
    const userScopes = ['site:list:agrogeo', 'site:update:agu', 'site:submissions:create:agu'];
    expect(clientGetUserSiteNames(userScopes)).toEqual(['agrogeo', 'agu']);
  });

  it('should extract site names from mixed access levels', () => {
    const userScopes = [
      'site:read:agrogeo',
      'site:list:agrogeo',
      'site:read:agu',
      'site:submissions:update:agu',
    ];
    expect(clientGetUserSiteNames(userScopes)).toEqual(['agrogeo', 'agu']);
  });

  it('should not include duplicate site names', () => {
    const userScopes = [
      'site:read:agrogeo',
      'site:update:agrogeo',
      'site:read:agu',
      'site:read:agu',
    ];
    expect(clientGetUserSiteNames(userScopes)).toEqual(['agrogeo', 'agu']);
  });

  it('should handle scopes with unrelated prefixes', () => {
    const userScopes = [
      'unrelated:prefix:agrogeo',
      'site:read:agrogeo',
      'other:prefix:agu',
      'site:read:agu',
    ];
    expect(clientGetUserSiteNames(userScopes)).toEqual(['agrogeo', 'agu']);
  });
});

describe('flattenScopeTree, job and machine', () => {
  it('flattenScopeTree returns every leaf once, sorted', () => {
    const tree = {
      b: 'x:b',
      a: { deep: { leaf: 'x:a:deep' }, other: 'x:a' },
      again: 'x:b',
    };
    expect(flattenScopeTree(tree)).toEqual(['x:a', 'x:a:deep', 'x:b']);
    expect(flattenScopeTree({})).toEqual([]);
  });

  it('job holds job:read, job:update and job:create:cli-check', () => {
    expect(job).toEqual({
      read: 'job:read',
      update: 'job:update',
      create: { cliCheck: 'job:create:cli-check' },
    });
    expect(flattenScopeTree(job)).toEqual(['job:create:cli-check', 'job:read', 'job:update']);
  });

  it('machine holds the seven worker-only scopes, each under machine:', () => {
    expect(machine).toEqual({
      workVersionFilesWrite: 'machine:work-versions:files:write',
      workVersionContainsWrite: 'machine:work-versions:contains:write',
      uploadsStage: 'machine:uploads:stage',
      uploadsCommit: 'machine:uploads:commit',
      submissionStatusWrite: 'machine:submissions:status:write',
      checkRunPdfStoredWrite: 'machine:check-runs:pdf-stored:write',
      endpointsInvoke: 'machine:endpoints:invoke',
    });
    expect(flattenScopeTree(machine).every((s) => s.startsWith('machine:'))).toBe(true);
  });

  it('machine:*, job:read and job:update are never role-holdable; other job: scopes may be', () => {
    for (const scope of [...flattenScopeTree(machine), job.read, job.update]) {
      expect(isRoleUnholdableScope(scope), scope).toBe(true);
    }
    for (const scope of [
      'job:create:cli-check',
      'work:read',
      'site:update',
      'system:admin',
      'app:works:feature',
    ]) {
      expect(isRoleUnholdableScope(scope), scope).toBe(false);
    }
  });

  it('scopes still reaches job and machine (tokens name them; role editors filter them)', () => {
    expect(scopes.job).toBe(job);
    expect(scopes.machine).toBe(machine);
  });

  it('every leaf of scopes matches ^[a-z]+(?::[a-z0-9-]+)+$', () => {
    // SCOPE_FORMAT_REGEX of scms-server's roles.server.ts, written out: scms-core cannot import it.
    const SCOPE_FORMAT_REGEX = /^[a-z]+(?::[a-z0-9-]+)+$/;
    const leaves = flattenScopeTree(scopes);
    expect(leaves.length).toBeGreaterThan(50);
    expect(leaves.filter((scope) => !SCOPE_FORMAT_REGEX.test(scope))).toEqual([]);
  });
});

describe('SCOPE_ALIASES', () => {
  it('canonicalScope maps each alias and leaves other scopes alone', () => {
    expect(Object.keys(SCOPE_ALIASES).length).toBeGreaterThan(0);
    for (const [legacy, canonical] of Object.entries(SCOPE_ALIASES)) {
      expect(canonicalScope(legacy)).toBe(canonical);
      expect(canonicalScope(canonical)).toBe(canonical);
    }
    expect(canonicalScope(scopes.site.read)).toBe(scopes.site.read);
    expect(canonicalScope('ext:test-site:feature')).toBe('ext:test-site:feature');
  });

  it('canonicalScopes maps each scope, drops duplicates and keeps the order', () => {
    const [legacy, canonical] = Object.entries(SCOPE_ALIASES)[0];
    expect(canonicalScopes(['work:list', legacy, canonical, 'site:read', 'work:list'])).toEqual([
      'work:list',
      canonical,
      'site:read',
    ]);
    expect(canonicalScopes([])).toEqual([]);
  });

  it('every alias target starts with ext: and matches the scope format', () => {
    for (const canonical of Object.values(SCOPE_ALIASES)) {
      expect(canonical.startsWith('ext:'), canonical).toBe(true);
      expect(canonical, canonical).toMatch(/^[a-z]+(?::[a-z0-9-]+)+$/);
    }
  });

  it('no alias target is itself an alias', () => {
    for (const canonical of Object.values(SCOPE_ALIASES)) {
      expect(Object.keys(SCOPE_ALIASES)).not.toContain(canonical);
    }
  });

  it('no alias names a core scope', () => {
    const core = new Set(flattenScopeTree(scopes));
    for (const [legacy, canonical] of Object.entries(SCOPE_ALIASES)) {
      expect(core.has(legacy), legacy).toBe(false);
      expect(core.has(canonical), canonical).toBe(false);
    }
  });
});

describe('system scopes', () => {
  it('system holds system:admin and one scope per system screen and power', () => {
    expect(system).toEqual({
      admin: 'system:admin',
      users: { read: 'system:users:read', manage: 'system:users:manage' },
      roles: { read: 'system:roles:read', manage: 'system:roles:manage' },
      systemRoles: { manage: 'system:system-roles:manage' },
      submissions: { manage: 'system:submissions:manage' },
      works: { users: { manage: 'system:works:users:manage' } },
      storage: { read: 'system:storage:read', manage: 'system:storage:manage' },
      migrate: { run: 'system:migrate:run' },
      email: { test: 'system:email:test' },
      services: { test: 'system:services:test' },
      jobs: { read: 'system:jobs:read', manage: 'system:jobs:manage' },
      cron: { read: 'system:cron:read', manage: 'system:cron:manage' },
      database: { read: 'system:database:read' },
      design: { read: 'system:design:read' },
      analytics: { read: 'system:analytics:read', manage: 'system:analytics:manage' },
      cspReports: { read: 'system:csp-reports:read', manage: 'system:csp-reports:manage' },
      computeHubs: { read: 'system:compute-hubs:read', manage: 'system:compute-hubs:manage' },
      peers: { read: 'system:peers:read', manage: 'system:peers:manage' },
      doi: {
        overrideLock: 'system:doi:override-lock',
        roles: { manage: 'system:doi:roles:manage' },
      },
      sites: { doiPrefix: { manage: 'system:sites:doi-prefix:manage' } },
    });
  });

  it('system has 30 leaves', () => {
    expect(flattenScopeTree(system)).toHaveLength(30);
  });

  it('every system leaf matches the scope format and starts with system:', () => {
    for (const scope of flattenScopeTree(system)) {
      expect(scope, scope).toMatch(/^system(?::[a-z0-9-]+)+$/);
    }
  });

  it('app.editor.feature is app:editor:feature', () => {
    expect(app.editor).toEqual({ feature: 'app:editor:feature' });
  });
});

describe('clientHasScope', () => {
  it('a raw scope in the list is an all grant with no site', () => {
    const user = { scopes: [app.settings.account.read, 'site:update'] };
    expect(clientHasScope(user, app.settings.account.read)).toBe(true);
    expect(clientHasScope(user, 'site:update')).toBe(true);
  });

  // On one site the browser mirrors userHasSiteScope in the server's site mode
  it('on a site, a raw site scope counts only in site scopes mode, as userHasSiteScope', () => {
    const raw = { scopes: ['site:update'] };
    expect(clientHasScope(raw, 'site:update', { siteName: 'test-site' })).toBe(false);
    expect(
      clientHasScope({ ...raw, site_mode: 'bypass' }, 'site:update', { siteName: 'test-site' }),
    ).toBe(false);
    expect(
      clientHasScope({ ...raw, site_mode: 'scopes' }, 'site:update', { siteName: 'test-site' }),
    ).toBe(true);
  });

  it('on a site, system:admin passes in site bypass mode and not in site scopes mode, whatever admin_bypass says', () => {
    const admin = { scopes: [system.admin], admin_bypass: false };
    expect(
      clientHasScope({ ...admin, site_mode: 'bypass' }, 'site:update', { siteName: 'test-site' }),
    ).toBe(true);
    expect(
      clientHasScope({ ...admin, admin_bypass: true, site_mode: 'scopes' }, 'site:update', {
        siteName: 'test-site',
      }),
    ).toBe(false);
    // the platform question still follows admin_bypass
    expect(clientHasScope({ ...admin, site_mode: 'bypass' }, app.dashboard.feature)).toBe(false);
  });

  it('a site scope with siteName matches the scope suffixed with the site name', () => {
    const user = { scopes: ['site:update:test-site'] };
    expect(clientHasScope(user, 'site:update', { siteName: 'test-site' })).toBe(true);
    expect(clientHasScope(user, 'site:update', { siteName: 'other-site' })).toBe(false);
    expect(clientHasScope(user, 'site:update')).toBe(false);
  });

  it('admin_bypass true passes every scope', () => {
    const user = { scopes: [system.admin], admin_bypass: true };
    expect(clientHasScope(user, app.settings.account.read)).toBe(true);
    expect(clientHasScope(user, 'site:update', { siteName: 'test-site' })).toBe(true);
    expect(clientHasScope(user, 'ext:anything:feature')).toBe(true);
  });

  it('admin_bypass false (or missing) and the scope missing is false, even holding system:admin', () => {
    expect(
      clientHasScope({ scopes: [system.admin], admin_bypass: false }, app.dashboard.feature),
    ).toBe(false);
    expect(clientHasScope({ scopes: [system.admin] }, app.dashboard.feature)).toBe(false);
    expect(clientHasScope({ scopes: [] }, app.dashboard.feature)).toBe(false);
    expect(clientHasScope({}, app.dashboard.feature)).toBe(false);
    expect(clientHasScope(null, app.dashboard.feature)).toBe(false);
    expect(clientHasScope(undefined, app.dashboard.feature)).toBe(false);
  });

  it('a non-site scope is never matched with a site suffix', () => {
    const user = { scopes: [`${app.dashboard.feature}:test-site`] };
    expect(clientHasScope(user, app.dashboard.feature, { siteName: 'test-site' })).toBe(false);
  });
});

describe('clientCheckSiteScopes keeps its any-of answers (deprecated)', () => {
  it('any listed scope held, raw or for the site, is enough', () => {
    const userScopes = ['site:read:test-site', app.sites.request];
    expect(clientCheckSiteScopes(userScopes, ['site:update', 'site:read'], 'test-site')).toBe(true);
    expect(clientCheckSiteScopes(userScopes, [app.sites.request], '')).toBe(true);
    expect(clientCheckSiteScopes(userScopes, ['site:update'], 'test-site')).toBe(false);
    expect(clientCheckSiteScopes(userScopes, ['site:read'], 'other-site')).toBe(false);
    expect(clientCheckSiteScopes(userScopes, [], 'test-site')).toBe(false);
  });

  it('a list holding system:admin passes every check', () => {
    expect(clientCheckSiteScopes([system.admin], ['site:update'], 'test-site')).toBe(true);
    expect(clientCheckSiteScopes([system.admin], [app.sites.request], '')).toBe(true);
  });
});
