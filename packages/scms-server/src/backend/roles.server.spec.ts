// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { app, job, site, system, work } from '@curvenote/scms-core/server';
import { SiteRole, SystemRole, WorkRole } from '@curvenote/scms-db';
import {
  DEFAULT_SYSTEM_ROLE_SCOPES,
  getSystemRoleScopes,
  hasDefaultScopeViaSystemRole,
  hasSiteScope,
  getWorkRoleScopes,
  hasWorkScope,
  isSystemRole,
  isSystemScope,
  isValidScopeFormat,
  MACHINE_SYSTEM_ROLES,
  systemRoleMayHoldSystemScopes,
  SYSTEM_ROLES,
} from './roles.server.js';
import { userHasScope } from './scopes.helpers.server.js';
import { ADMIN_SYSTEM_SCOPES } from './adminScopes.js';
import { makeUser } from '../testing/index.js';

describe('isSystemRole / SYSTEM_ROLES', () => {
  test('accepts every Prisma SystemRole value', () => {
    for (const role of Object.values(SystemRole)) {
      expect(isSystemRole(role)).toBe(true);
    }
  });

  test('rejects arbitrary strings', () => {
    expect(isSystemRole('SUPERADMIN')).toBe(false);
    expect(isSystemRole('')).toBe(false);
  });

  test('SYSTEM_ROLES lists each enum member once', () => {
    expect(SYSTEM_ROLES.length).toBe(Object.values(SystemRole).length);
    expect(new Set(SYSTEM_ROLES).size).toBe(SYSTEM_ROLES.length);
  });
});

describe('work role scope mapping', () => {
  test('only OWNER may update work user assignments; CONTRIBUTORS may read', () => {
    expect(hasWorkScope(WorkRole.OWNER, work.id.users.update)).toBe(true);
    expect(hasWorkScope(WorkRole.CONTRIBUTOR, work.id.users.update)).toBe(false);
    expect(hasWorkScope(WorkRole.CONTRIBUTOR, work.id.users.read)).toBe(true);
    expect(hasWorkScope(WorkRole.VIEWER, work.id.users.read)).toBe(true);
    expect(hasWorkScope(WorkRole.VIEWER, work.id.users.update)).toBe(false);
  });

  test('only OWNER may archive a work', () => {
    expect(hasWorkScope(WorkRole.OWNER, work.id.archive)).toBe(true);
    expect(hasWorkScope(WorkRole.CONTRIBUTOR, work.id.archive)).toBe(false);
    expect(hasWorkScope(WorkRole.VIEWER, work.id.archive)).toBe(false);
  });

  test('OWNER & CONTRIBUTOR may dispatch checks; all roles may read', () => {
    expect(hasWorkScope(WorkRole.OWNER, work.id.checks.dispatch)).toBe(true);
    expect(hasWorkScope(WorkRole.CONTRIBUTOR, work.id.checks.dispatch)).toBe(true);
    expect(hasWorkScope(WorkRole.VIEWER, work.id.checks.dispatch)).toBe(false);
    expect(hasWorkScope(WorkRole.VIEWER, work.id.checks.read)).toBe(true);
    expect(hasWorkScope(WorkRole.CONTRIBUTOR, work.id.checks.read)).toBe(true);
  });

  test('only OWNER may submit a draft', () => {
    expect(hasWorkScope(WorkRole.OWNER, 'work:submissions:submit')).toBe(true);
    expect(hasWorkScope(WorkRole.CONTRIBUTOR, 'work:submissions:submit')).toBe(false);
    expect(hasWorkScope(WorkRole.VIEWER, 'work:submissions:submit')).toBe(false);
  });

  test('the submit scope leaves every other work scope where the CLI expects it', () => {
    const contributorScopes = [
      'work:read',
      'work:update',
      'work:submissions:list',
      'work:submissions:read',
      'work:submissions:create',
      'work:submissions:update',
      'work:submissions:versions:create',
      'work:users:read',
      'work:checks:read',
      'work:checks:dispatch',
    ];
    expect(getWorkRoleScopes(WorkRole.CONTRIBUTOR).sort()).toEqual([...contributorScopes].sort());
    expect(getWorkRoleScopes(WorkRole.VIEWER).sort()).toEqual(
      ['work:read', 'work:users:read', 'work:checks:read'].sort(),
    );
    expect(getWorkRoleScopes(WorkRole.OWNER).sort()).toEqual(
      [
        ...contributorScopes,
        'work:submissions:delete',
        'work:users:update',
        'work:submissions:submit',
        'work:archive',
      ].sort(),
    );
  });
});

describe('DEFAULT_SYSTEM_ROLE_SCOPES', () => {
  test('SERVICE grants work.list, work.create and the route scopes only, not system.admin', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.SERVICE]).toEqual([
      work.list,
      work.create,
      app.works.createDraft,
      app.uploads.create,
      app.routers.create,
      job.create.cliCheck,
      app.users.search,
      app.help.request,
    ]);
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.SERVICE]).not.toContain(system.admin);
  });

  // USER holds work:create for POST /v1/works only: the app's new-draft intent and the site
  // upload options ask for app:works:create-draft, which USER does not hold, so a plain user
  // cannot start a draft work from My Works
  test('USER holds work:create but not app:works:create-draft or app:works:upload', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]).toContain(work.create);
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]).not.toContain(app.works.createDraft);
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]).not.toContain(app.works.upload);
  });

  test('SYSTEM_SERVICE grants system.admin only', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.SYSTEM_SERVICE]).toEqual([system.admin]);
  });

  test('ADMIN default is ADMIN_SYSTEM_SCOPES, with system.admin, not web-article-generation or metadata-extract', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.ADMIN]).toEqual([...ADMIN_SYSTEM_SCOPES]);
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.ADMIN]).toContain(system.admin);
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.ADMIN]).not.toContain(
      app.works.webArticleGeneration,
    );
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.ADMIN]).not.toContain(app.works.metadataExtract);
  });

  test('SYSTEM_SERVICE default is [system:admin]', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.SYSTEM_SERVICE]).toEqual([system.admin]);
  });
});

describe('MACHINE_SYSTEM_ROLES', () => {
  test('includes site and platform machine roles', () => {
    expect(MACHINE_SYSTEM_ROLES).toEqual([SystemRole.SERVICE, SystemRole.SYSTEM_SERVICE]);
  });
});

describe('default system role scope mapping', () => {
  test('uses default hardcoded mapping by default', () => {
    expect(hasDefaultScopeViaSystemRole(SystemRole.ADMIN, 'system:admin')).toBe(true);
    expect(hasDefaultScopeViaSystemRole(SystemRole.SYSTEM_SERVICE, 'system:admin')).toBe(true);
    expect(hasDefaultScopeViaSystemRole(SystemRole.SERVICE, 'system:admin')).toBe(false);
    expect(hasDefaultScopeViaSystemRole(SystemRole.ADMIN, 'app:settings:read')).toBe(false);
  });

  test('returns default system scopes', () => {
    expect(getSystemRoleScopes(SystemRole.ADMIN)).toContain('system:admin');
    expect(hasDefaultScopeViaSystemRole(SystemRole.ADMIN, 'system:admin')).toBe(true);
  });

  test('userHasScope resolves against loaded user.system_scopes', () => {
    const user = makeUser({ system_role: SystemRole.ADMIN, system_scopes: ['app:dashboard:read'] });

    expect(userHasScope(user, 'app:dashboard:read')).toBe(true);
    expect(userHasScope(user, 'app:platform:admin')).toBe(false);
  });
});

describe('site tags scopes', () => {
  const tagScopes = [
    site.tags.list,
    site.tags.read,
    site.tags.create,
    site.tags.update,
    site.tags.delete,
  ];

  test('ADMIN has the full site:tags.* family', () => {
    for (const scope of tagScopes) {
      expect(hasSiteScope(SiteRole.ADMIN, scope)).toBe(true);
    }
  });

  test.each([SiteRole.MEMBER, SiteRole.SUBMITTER, SiteRole.PUBLIC, SiteRole.UNRESTRICTED])(
    '%s has no site:tags.* scopes',
    (role) => {
      for (const scope of tagScopes) {
        expect(hasSiteScope(role, scope)).toBe(false);
      }
    },
  );

  test('MEMBER still has kinds.list and still lacks tags.list', () => {
    expect(hasSiteScope(SiteRole.MEMBER, site.kinds.list)).toBe(true);
    expect(hasSiteScope(SiteRole.MEMBER, site.tags.list)).toBe(false);
  });
});

describe('site doi scopes', () => {
  test('ADMIN has read, register and configure', () => {
    for (const scope of [site.doi.read, site.doi.register, site.doi.configure]) {
      expect(hasSiteScope(SiteRole.ADMIN, scope)).toBe(true);
    }
  });

  test('MEMBER has read but not register or configure', () => {
    expect(hasSiteScope(SiteRole.MEMBER, site.doi.read)).toBe(true);
    expect(hasSiteScope(SiteRole.MEMBER, site.doi.register)).toBe(false);
    expect(hasSiteScope(SiteRole.MEMBER, site.doi.configure)).toBe(false);
  });

  test.each([SiteRole.SUBMITTER, SiteRole.PUBLIC, SiteRole.UNRESTRICTED])(
    '%s has no doi scopes',
    (role) => {
      for (const scope of [site.doi.read, site.doi.register, site.doi.configure]) {
        expect(hasSiteScope(role, scope)).toBe(false);
      }
    },
  );

  test('doi scopes match the scope format', () => {
    for (const scope of [site.doi.read, site.doi.register, site.doi.configure]) {
      expect(isValidScopeFormat(scope)).toBe(true);
    }
  });
});

describe('isSystemScope / systemRoleMayHoldSystemScopes', () => {
  test('matches the system: namespace only', () => {
    expect(isSystemScope(system.admin)).toBe(true);
    expect(isSystemScope('system:anything')).toBe(true);
    expect(isSystemScope('app:platform:admin')).toBe(false);
    expect(isSystemScope('systemic:admin')).toBe(false);
  });

  test('only ADMIN and SYSTEM_SERVICE may hold system:* scopes', () => {
    expect(systemRoleMayHoldSystemScopes(SystemRole.ADMIN)).toBe(true);
    expect(systemRoleMayHoldSystemScopes(SystemRole.SYSTEM_SERVICE)).toBe(true);
    expect(systemRoleMayHoldSystemScopes(SystemRole.USER)).toBe(false);
    expect(systemRoleMayHoldSystemScopes(SystemRole.SERVICE)).toBe(false);
    expect(systemRoleMayHoldSystemScopes(SystemRole.ANON)).toBe(false);
    expect(systemRoleMayHoldSystemScopes(null)).toBe(false);
  });

  test('the defaults keep system:* on the roles that may hold it', () => {
    for (const role of SYSTEM_ROLES) {
      const hasSystemScope = DEFAULT_SYSTEM_ROLE_SCOPES[role].some(isSystemScope);
      expect(hasSystemScope && !systemRoleMayHoldSystemScopes(role)).toBe(false);
    }
  });
});

describe('site compute scopes', () => {
  test('ADMIN has read and update', () => {
    for (const scope of [site.compute.read, site.compute.update]) {
      expect(hasSiteScope(SiteRole.ADMIN, scope)).toBe(true);
    }
  });

  test.each([SiteRole.MEMBER, SiteRole.SUBMITTER, SiteRole.PUBLIC, SiteRole.UNRESTRICTED])(
    '%s has no compute scopes',
    (role) => {
      for (const scope of [site.compute.read, site.compute.update]) {
        expect(hasSiteScope(role, scope)).toBe(false);
      }
    },
  );

  test('compute scopes match the scope format', () => {
    for (const scope of [site.compute.read, site.compute.update]) {
      expect(isValidScopeFormat(scope)).toBe(true);
    }
  });
});
