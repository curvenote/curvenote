// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect } from 'vitest';
import { SiteRole, SystemRole } from '@curvenote/scms-db';
import {
  getUserScopesSet,
  userCanSubmitToSite,
  userHasScope,
  userHasScopes,
  userHasSiteScope,
  userHasWorkScope,
} from './scopes.helpers.server.js';
import { site, system } from '@curvenote/scms-core/server';
import { makeUser, type MakeUserOptions } from '../testing/index.js';

/** A user as `getUserById` loads it, from the shared fixtures. */
function createUser(overrides: MakeUserOptions = {}) {
  return makeUser({ id: 'user-1', ...overrides });
}

function roleWithScopes(scopes: string[]) {
  return { name: `role-${scopes.join('-') || 'none'}`, scopes };
}

function siteRole(siteName: string, role: SiteRole) {
  return { site: { id: `site-${siteName}`, name: siteName }, role };
}

describe('userHasScope', () => {
  test('returns false when user is undefined', () => {
    expect(userHasScope(undefined, 'foo')).toBe(false);
  });

  test('returns true for system admin regardless of requested scope', () => {
    const user = createUser({ system_role: SystemRole.ADMIN });
    expect(userHasScope(user, 'anything')).toBe(true);
  });

  test('system admin needs web-article-generation granted when ignoreSystemAdmin is set', () => {
    const scope = 'app:works:web-article-generation';
    const admin = createUser({ system_role: SystemRole.ADMIN });
    expect(userHasScope(admin, scope, undefined, { ignoreSystemAdmin: true })).toBe(false);

    const grantedAdmin = createUser({
      system_role: SystemRole.ADMIN,
      custom_roles: [roleWithScopes([scope])],
    });
    expect(userHasScope(grantedAdmin, scope, undefined, { ignoreSystemAdmin: true })).toBe(true);
  });

  test('aggregates user.role.scopes across all roles', () => {
    const user = createUser({
      custom_roles: [roleWithScopes(['a']), roleWithScopes(['b', 'c'])],
    });
    expect(userHasScope(user, 'a')).toBe(true);
    expect(userHasScope(user, 'b')).toBe(true);
    expect(userHasScope(user, 'c')).toBe(true);
    expect(userHasScope(user, 'd')).toBe(false);
  });

  test('ignores non-array or non-string scopes fields safely', () => {
    const user = createUser({ custom_roles: [roleWithScopes(['ok'])] });
    // a stored role whose scopes field is not an array of strings
    user.roles.unshift({ role: { scopes: null } } as any, { role: { scopes: [{}] } } as any);
    expect(userHasScope(user, 'ok')).toBe(true);
    expect(userHasScope(user, 'bad')).toBe(false);
  });

  test('returns false for site: scope when user has no site_roles', () => {
    const user = createUser({ custom_roles: [] });
    expect(userHasScope(user, 'site:read:mysite')).toBe(false);
  });

  test('returns false for site: scope when site_roles do not match site name', () => {
    const user = createUser({
      site_roles: [siteRole('othersite', SiteRole.ADMIN)],
    });
    expect(userHasScope(user, `${site.read}:mysite`)).toBe(false);
  });

  test('returns true for site: scope (inferred) when matching site role has raw scope', () => {
    const user = createUser({
      site_roles: [siteRole('mysite', SiteRole.MEMBER)],
    });
    expect(userHasScope(user, `${site.read}:mysite`)).toBe(true);
  });

  test('returns false for site: scope (inferred) when matching site role lacks raw scope', () => {
    const user = createUser({
      // PUBLIC only has site.read, so choose a scope they don't have, e.g., site.update
      site_roles: [siteRole('mysite', SiteRole.PUBLIC)],
    });
    expect(userHasScope(user, `${site.update}:mysite`)).toBe(false);
  });

  test('handles malformed site: scopes (no site suffix) by returning false', () => {
    const user = createUser({
      site_roles: [siteRole('mysite', SiteRole.SUBMITTER)],
    });
    expect(userHasScope(user, site.read)).toBe(false);
  });

  test('returns true for site override branch when siteName is provided and raw scope matches', () => {
    const user = createUser({
      site_roles: [siteRole('mysite', SiteRole.PUBLIC)],
    });
    // siteName override provided; scope is treated as raw
    expect(userHasScope(user, site.read, 'mysite')).toBe(true);
  });

  test('returns false for site override branch when raw scope does not match', () => {
    const user = createUser({
      site_roles: [siteRole('mysite', SiteRole.PUBLIC)],
    });
    expect(userHasScope(user, site.update, 'mysite')).toBe(false);
  });

  test('does not strip suffix in override branch; passing suffixed scope with override returns false', () => {
    const user = createUser({
      site_roles: [siteRole('mysite', SiteRole.SUBMITTER)],
    });
    // We pass a suffixed scope while also providing a siteName; code treats scope as raw
    expect(userHasScope(user, `${site.read}:othersite`, 'mysite')).toBe(false);
  });
});

describe('userHasScopes', () => {
  test('returns true when all requested scopes are satisfied', () => {
    const user = createUser({
      custom_roles: [roleWithScopes(['x', 'y'])],
      site_roles: [siteRole('mysite', SiteRole.PUBLIC)],
    });
    expect(userHasScopes(user, ['x', `${site.read}:mysite`])).toBe(true);
  });

  test('returns false when any requested scope is not satisfied', () => {
    const user = createUser({ custom_roles: [roleWithScopes(['x'])] });
    expect(userHasScopes(user, ['x', 'y'])).toBe(false);
  });

  test('returns false when user is undefined', () => {
    expect(userHasScopes(undefined, ['a'])).toBe(false);
  });
});

describe('userCanSubmitToSite', () => {
  const neuroLetters = {
    name: 'neuro-letters',
    private: false,
    restricted: false,
    external: false,
  };
  const testExtension = {
    getOperatedSites: () => ['test-site'],
    getSiteSubmitScope: () => 'ext:test-ext:feature',
  };
  const testSite = { name: 'test-site', private: false, restricted: false, external: true };

  test('anyone signed in can submit to a public site with open submissions', () => {
    expect(userCanSubmitToSite(createUser(), neuroLetters, [])).toBe(true);
  });

  test('a restricted site needs the submissions create scope', () => {
    const restricted = { ...neuroLetters, restricted: true };
    expect(userCanSubmitToSite(createUser(), restricted, [])).toBe(false);
    const submitter = createUser({ site_roles: [siteRole('neuro-letters', SiteRole.SUBMITTER)] });
    expect(userCanSubmitToSite(submitter, restricted, [])).toBe(true);
  });

  test('a private site needs it too', () => {
    expect(userCanSubmitToSite(createUser(), { ...neuroLetters, private: true }, [])).toBe(false);
  });

  test("a site that isn't external ignores an extension's submit scope", () => {
    const restricted = { ...neuroLetters, name: 'test-site', restricted: true };
    const featureUser = createUser({ custom_roles: [roleWithScopes(['ext:test-ext:feature'])] });
    expect(userCanSubmitToSite(featureUser, restricted, [testExtension])).toBe(false);
    expect(userCanSubmitToSite(createUser(), { ...restricted, restricted: false }, [])).toBe(true);
  });

  test("an external site needs its extension's submit scope, even when it is public", () => {
    const featureUser = createUser({ custom_roles: [roleWithScopes(['ext:test-ext:feature'])] });
    expect(userCanSubmitToSite(featureUser, testSite, [testExtension])).toBe(true);
    expect(userCanSubmitToSite(createUser(), testSite, [testExtension])).toBe(false);
  });

  test('a site role gives no access to an external site', () => {
    const submitter = createUser({ site_roles: [siteRole('test-site', SiteRole.SUBMITTER)] });
    const restricted = { ...testSite, restricted: true };
    expect(userCanSubmitToSite(submitter, restricted, [testExtension])).toBe(false);
  });

  test('an external site whose extension names no submit scope is closed to everyone', () => {
    const featureUser = createUser({ custom_roles: [roleWithScopes(['ext:test-ext:feature'])] });
    const ungated = { getOperatedSites: () => ['test-site'] };
    expect(userCanSubmitToSite(featureUser, testSite, [ungated])).toBe(false);
    expect(userCanSubmitToSite(featureUser, testSite, [])).toBe(false);
  });
});

describe('system:* scopes only come from the ADMIN and SYSTEM_SERVICE system roles', () => {
  test('a custom role carrying system:admin does not make the user a system admin', () => {
    const user = createUser({
      system_role: SystemRole.USER,
      custom_roles: [roleWithScopes([system.admin, 'app:platform:admin'])],
    });
    expect(userHasScope(user, system.admin)).toBe(false);
    expect(userHasScope(user, 'anything')).toBe(false);
    expect(userHasScope(user, 'app:platform:admin')).toBe(true);
    expect(getUserScopesSet(user).has(system.admin)).toBe(false);
  });

  test('a USER system role whose loaded scopes include system:admin is not a system admin', () => {
    const user = createUser({
      system_role: SystemRole.USER,
      system_scopes: [system.admin, 'app:works:feature'],
    });
    expect(userHasScope(user, system.admin)).toBe(false);
    expect(userHasScope(user, 'anything')).toBe(false);
    expect(userHasScope(user, 'app:works:feature')).toBe(true);
    expect(userHasSiteScope(user, site.update, 'site-1')).toBe(false);
    expect(userHasWorkScope(user, 'work:read', 'work-1')).toBe(false);
    expect(getUserScopesSet(user).has(system.admin)).toBe(false);
  });

  test.each([SystemRole.ADMIN, SystemRole.SYSTEM_SERVICE])(
    '%s with system:admin in its loaded scopes is still a system admin',
    (role) => {
      const user = createUser({ system_role: role, system_scopes: [system.admin] });
      expect(userHasScope(user, system.admin)).toBe(true);
      expect(userHasSiteScope(user, site.update, 'site-1')).toBe(true);
      expect(userHasWorkScope(user, 'work:read', 'work-1')).toBe(true);
    },
  );
});
