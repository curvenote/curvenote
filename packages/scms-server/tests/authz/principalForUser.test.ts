/* eslint-disable import/no-extraneous-dependencies */
/**
 * A user's grants, built from the same inputs the three scope helpers read today.
 *
 * System scopes (the loaded `SystemRoleScope` row, else the code default, filter) and
 * custom role scopes become `all` grants; site and work roles become grants on that site or work
 * id only. `system:admin` is an ordinary grant.
 */
import { describe, expect, test } from 'vitest';
import { SiteRole, SystemRole, WorkRole } from '@curvenote/scms-db';
import { app, system, work } from '@curvenote/scms-core/server';
import {
  anonymousPrincipal,
  effectiveSystemScopes,
  jobOwnerGrants,
  principalForUser,
  type Grant,
  type PrincipalUser,
} from '../../src/backend/authz/index.js';
import {
  DEFAULT_SYSTEM_ROLE_SCOPES,
  getSiteRoleScopes,
  getWorkRoleScopes,
} from '../../src/backend/roles.server.js';
import { FIXTURE_SITES, FIXTURE_WORKS, makeUser, users } from '../../src/testing/index.js';

const bySource = (grants: readonly Grant[], via: Grant['via']) =>
  grants.filter((g) => g.via === via);

/** The USER code default's size. */
const USER_DEFAULTS = DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER].length;

describe('principalForUser: system and custom role scopes', () => {
  test("a USER's default system scopes become all grants via system_role", () => {
    const p = principalForUser(users.user());
    expect(p.kind).toBe('user');
    const grants = bySource(p.grants, 'system_role');
    expect(grants).toHaveLength(USER_DEFAULTS);
    expect(grants.every((g) => g.resource.kind === 'all')).toBe(true);
    expect(grants.map((g) => g.scope).sort()).toEqual(
      [...DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]].sort(),
    );
    expect(p.grants).toHaveLength(USER_DEFAULTS);
  });

  test('a SystemRoleScope row wins over the code default; a user without system_scopes gets the default', () => {
    const fromRow = principalForUser(makeUser({ system_scopes: [work.create] }));
    expect(fromRow.grants.map((g) => g.scope)).toEqual([work.create]);

    const fromDefault = principalForUser(makeUser({ system_scopes: null }));
    expect(fromDefault.grants.map((g) => g.scope).sort()).toEqual(
      [...DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]].sort(),
    );
    expect(effectiveSystemScopes(makeUser({ system_scopes: null })).sort()).toEqual(
      [...DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]].sort(),
    );
  });

  test('system:* scopes are dropped for a role that may not hold them', () => {
    const p = principalForUser(makeUser({ system_scopes: [system.admin, app.works.feature] }));
    expect(p.grants.map((g) => g.scope)).toEqual([app.works.feature]);
    expect(p.grants.some((g) => g.scope === system.admin)).toBe(false);

    const admin = principalForUser(users.systemAdmin());
    expect(admin.grants).toEqual([
      { scope: system.admin, resource: { kind: 'all' }, via: 'system_role' },
    ]);
  });

  test('custom role scopes become all grants via custom_role, minus system:*', () => {
    const user = makeUser({
      system_scopes: [],
      custom_roles: [
        { name: 'one', scopes: [app.platform.admin, system.admin] },
        { name: 'two', scopes: ['site:read'] },
      ],
    });
    const p = principalForUser(user);
    expect(p.grants).toEqual([
      { scope: app.platform.admin, resource: { kind: 'all' }, via: 'custom_role' },
      { scope: 'site:read', resource: { kind: 'all' }, via: 'custom_role' },
    ]);
  });
});

describe('principalForUser: site and work roles', () => {
  test.each([
    SiteRole.ADMIN,
    SiteRole.MEMBER,
    SiteRole.SUBMITTER,
    SiteRole.PUBLIC,
    SiteRole.UNRESTRICTED,
  ])('a site role gives every scope of that role on that site id only (%s)', (role) => {
    const user = makeUser({
      system_scopes: [],
      site_roles: [{ site: FIXTURE_SITES.science, role }],
    });
    const grants = bySource(principalForUser(user).grants, 'site_role');
    expect(grants).toHaveLength(getSiteRoleScopes(role).length);
    expect(grants.map((g) => g.scope).sort()).toEqual([...getSiteRoleScopes(role)].sort());
    expect(
      grants.every((g) => g.resource.kind === 'site' && g.resource.id === FIXTURE_SITES.science.id),
    ).toBe(true);
  });

  test('a work role gives every scope of that role on that work id only', () => {
    for (const role of [WorkRole.OWNER, WorkRole.CONTRIBUTOR, WorkRole.VIEWER]) {
      const user = makeUser({
        system_scopes: [],
        work_roles: [{ work_id: FIXTURE_WORKS.mine.id, role }],
      });
      const grants = bySource(principalForUser(user).grants, 'work_role');
      expect(grants.map((g) => g.scope).sort()).toEqual([...getWorkRoleScopes(role)].sort());
      expect(
        grants.every((g) => g.resource.kind === 'work' && g.resource.id === FIXTURE_WORKS.mine.id),
      ).toBe(true);
    }
  });

  test('extra grants are appended', () => {
    const extra: Grant[] = [{ scope: 'job:read', resource: { kind: 'job', id: 'j-1' } }];
    const p = principalForUser(makeUser({ system_scopes: [] }), extra);
    expect(p.grants).toEqual(extra);
  });
});

describe('principalForUser: inputs the helpers accept today', () => {
  test('non-array or non-string scopes are ignored as today', () => {
    const user = {
      id: 'u-odd',
      system_role: SystemRole.USER,
      system_scopes: 'site:read',
      roles: [
        { role: { scopes: 'site:read' } },
        { role: { scopes: ['site:read', 42] } },
        { role: { scopes: null } },
      ],
    } as unknown as PrincipalUser;
    expect(() => principalForUser(user)).not.toThrow();
    const p = principalForUser(user);
    // A malformed system_scopes falls back to the code default, as getLoadedSystemScopes does.
    expect(bySource(p.grants, 'system_role')).toHaveLength(USER_DEFAULTS);
    expect(bySource(p.grants, 'custom_role')).toEqual([]);

    const mixedRow = principalForUser({
      id: 'u-mixed',
      system_role: SystemRole.USER,
      system_scopes: ['app:works:feature', 7],
    } as unknown as PrincipalUser);
    expect(bySource(mixedRow.grants, 'system_role')).toHaveLength(USER_DEFAULTS);
  });

  test('a user object with missing arrays (as userHasWorkScope accepts) builds', () => {
    const p = principalForUser({ id: 'u-bare', system_role: SystemRole.USER });
    expect(p).toMatchObject({ kind: 'user', userId: 'u-bare' });
    expect(p.grants).toHaveLength(USER_DEFAULTS);
    const nullRole = principalForUser({ id: 'u-none', system_role: null as never });
    expect(nullRole.grants).toEqual([]);
  });
});

describe('job owners and anonymous', () => {
  test('jobOwnerGrants gives job:read and job:update on the job only to the invoker', () => {
    const job = { id: 'job-1', invoked_by_id: 'u-1' };
    expect(jobOwnerGrants(job, 'u-1')).toEqual([
      { scope: 'job:read', resource: { kind: 'job', id: 'job-1' }, via: 'job_owner' },
      { scope: 'job:update', resource: { kind: 'job', id: 'job-1' }, via: 'job_owner' },
    ]);
    expect(jobOwnerGrants(job, 'u-2')).toEqual([]);
    expect(jobOwnerGrants({ id: 'job-2', invoked_by_id: null }, 'u-1')).toEqual([]);
    expect(jobOwnerGrants({ id: 'job-3', invoked_by_id: '' }, '')).toEqual([]);
  });

  test('anonymousPrincipal has no grants by default', () => {
    expect(anonymousPrincipal()).toEqual({ kind: 'anonymous', grants: [] });
    expect(anonymousPrincipal(['site:read']).grants).toEqual([
      { scope: 'site:read', resource: { kind: 'all' }, via: 'anon_role' },
    ]);
  });
});
