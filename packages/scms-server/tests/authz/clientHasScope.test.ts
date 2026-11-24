/* eslint-disable import/no-extraneous-dependencies */
/**
 * The browser's one scope check, `clientHasScope`, mirrors the server.
 * The browser gets the flat scope list (`getUserScopesSet`, sent as `scopes`), the user DTO's
 * `admin_bypass` (true while the general mode is `bypass` and the user holds system:admin) and
 * `site_mode` (the server's `api.authzEnforce.site`).
 *
 * One truth table for every fixture user, raw site and work scopes from a custom role and from
 * a system-role row among them, in every mix of modes. A question about one site (`siteName`) is
 * the site screens' question, `userHasSiteScope` on that site (what `withAppSiteContext` asks):
 * under the site bypass a raw site scope counts on no site, and system:admin on every site; in
 * site scopes mode a raw scope is an all grant. Any other question is `userHasScope` on the
 * platform.
 */
import { afterEach, describe, expect, test } from 'vitest';
import {
  app,
  clientHasScope,
  flattenScopeTree,
  site,
  system,
  work,
} from '@curvenote/scms-core/server';
import { SiteRole, SystemRole } from '@curvenote/scms-db';
import {
  authzEnforceMode,
  setAuthzEnforceForTests,
} from '../../src/backend/authz/shadow.server.js';
import {
  getUserScopesSet,
  scopeHolderFor,
  userAdminBypass,
  userHasScope,
  userHasSiteScope,
} from '../../src/backend/scopes.helpers.server.js';
import { DEFAULT_SYSTEM_ROLE_SCOPES } from '../../src/backend/roles.server.js';
import { formatMyUserDTO } from '../../src/backend/format.server.js';
import {
  FIXTURE_SITES,
  PERSONAS,
  makeUser,
  routeCtx,
  users,
  type FixtureUser,
} from '../../src/testing/index.js';

const SUBJECTS: { name: string; make(): FixtureUser | undefined }[] = [
  ...PERSONAS.filter(({ name }) => name !== 'anonymous'),
  { name: 'explicit-admin', make: users.explicitAdmin },
  {
    name: 'admin-without-settings-tokens',
    make: () => users.systemAdminWithout(app.settings.tokens.read),
  },
  { name: 'admin-without-site-update', make: () => users.systemAdminWithout(site.update) },
  { name: 'admin-without-system-admin', make: () => users.systemAdminWithout(system.admin) },
  { name: 'custom-role', make: () => users.customRole([app.works.upload, site.update]) },
  {
    name: 'custom-role-raw-site-and-work',
    make: () => users.customRole([site.read, site.submissions.list, work.id.read, work.create]),
  },
  {
    name: 'system-role-row-raw-site-and-work',
    make: () =>
      makeUser({
        system_scopes: [...DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER], site.read, work.id.read],
      }),
  },
  {
    name: 'site-member-with-raw-site-update',
    make: () =>
      makeUser({
        site_roles: [{ site: FIXTURE_SITES.science, role: SiteRole.MEMBER }],
        custom_roles: [{ name: 'raw-site-update', scopes: [site.update] }],
      }),
  },
];

/**
 * What the browser asks about: every app and system scope and the raw work scopes on the platform,
 * and every site scope on a site.
 */
const PLATFORM_SCOPES = [...flattenScopeTree({ app, system }), ...flattenScopeTree(work)];
const SITE_SCOPES = flattenScopeTree(site);

/** The browser's view of a user, as root.tsx sends it: the flat scopes and the DTO's flags. */
function browserView(user: FixtureUser) {
  return {
    scopes: Array.from(getUserScopesSet(user)),
    admin_bypass: userAdminBypass(user),
    site_mode: authzEnforceMode('site'),
  };
}

function disagreements(): string[] {
  const out: string[] = [];
  for (const subject of SUBJECTS) {
    const user = subject.make();
    if (!user) continue;
    const view = browserView(user);
    for (const scope of PLATFORM_SCOPES) {
      const server = userHasScope(user, scope);
      if (clientHasScope(view, scope) !== server) out.push(`${subject.name} ${scope}: ${server}`);
    }
    for (const scope of SITE_SCOPES) {
      for (const s of [FIXTURE_SITES.science, FIXTURE_SITES.other]) {
        const server = userHasSiteScope(user, scope, s.id);
        if (clientHasScope(view, scope, { siteName: s.name }) !== server) {
          out.push(`${subject.name} ${scope} ${s.name}: ${server}`);
        }
      }
    }
  }
  return out;
}

afterEach(() => setAuthzEnforceForTests(null));

describe('clientHasScope and the server agree', () => {
  test('in bypass mode (the default)', () => {
    expect(disagreements()).toEqual([]);
  });

  for (const work of ['bypass', 'scopes'] as const) {
    for (const siteMode of ['bypass', 'scopes'] as const) {
      for (const general of ['bypass', 'scopes'] as const) {
        test(`with work: ${work}, site: ${siteMode}, general: ${general}`, () => {
          setAuthzEnforceForTests({ work, site: siteMode, general });
          expect(disagreements()).toEqual([]);
        });
      }
    }
  }
});

describe('admin_bypass on the user DTO', () => {
  test('true for a holder of system:admin while the general mode is bypass', () => {
    expect(userAdminBypass(users.systemAdmin())).toBe(true);
    expect(userAdminBypass(users.explicitAdmin())).toBe(true);
    expect(userAdminBypass(users.serviceAccount())).toBe(true);
    expect(userAdminBypass(users.user())).toBe(false);
    expect(userAdminBypass(users.platformAdmin())).toBe(false);
    expect(userAdminBypass(users.systemAdminWithout(system.admin))).toBe(false);
    expect(userAdminBypass(undefined)).toBe(false);
  });

  test('false for everyone once the general mode is scopes; the work and site modes do not change it', () => {
    setAuthzEnforceForTests({ work: 'scopes', site: 'scopes' });
    expect(userAdminBypass(users.explicitAdmin())).toBe(true);
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(userAdminBypass(users.explicitAdmin())).toBe(false);
    expect(userAdminBypass(users.systemAdmin())).toBe(false);
  });

  test('scopeHolderFor is the browser view a loader filters with', () => {
    const admin = users.explicitAdmin();
    expect(scopeHolderFor(admin)).toEqual(browserView(admin));
    expect(scopeHolderFor(users.user())).toEqual({
      scopes: Array.from(getUserScopesSet(users.user())),
      admin_bypass: false,
      site_mode: 'bypass',
    });
  });

  test('formatMyUserDTO carries the site mode', () => {
    expect(formatMyUserDTO(routeCtx({ user: users.user() }) as never).site_mode).toBe('bypass');
    setAuthzEnforceForTests({ site: 'scopes' });
    expect(formatMyUserDTO(routeCtx({ user: users.user() }) as never).site_mode).toBe('scopes');
  });

  test('formatMyUserDTO carries it', () => {
    expect(formatMyUserDTO(routeCtx({ user: users.explicitAdmin() }) as never).admin_bypass).toBe(
      true,
    );
    expect(formatMyUserDTO(routeCtx({ user: users.user() }) as never).admin_bypass).toBe(false);
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(formatMyUserDTO(routeCtx({ user: users.explicitAdmin() }) as never).admin_bypass).toBe(
      false,
    );
  });
});
