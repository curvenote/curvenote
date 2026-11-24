/* eslint-disable import/no-extraneous-dependencies */
/**
 * `api.authzEnforce.{work,site,general}` decides, per helper, whether the answer is
 * today's (`bypass`: the legacy code, where system:admin passes everything) or `authorize()` over
 * the principal's explicit grants (`scopes`: no bypass, and `ignoreSystemAdmin` has nothing to
 * ignore). Every entry defaults to `bypass`; a missing or unknown value reads `bypass`.
 *
 * `userHasGlobalScope` asks whether the user holds any of the scopes on every resource
 * of a kind: in `bypass` that is "holds system:admin", in `scopes` an `all` grant of one of them.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { app, flattenScopeTree, site, system, work } from '@curvenote/scms-core/server';
import { ADMIN_SYSTEM_SCOPES } from '../../src/backend/adminScopes.js';
import { decide } from '../../src/backend/authz/authorize.js';
import { currentAnonScopes } from '../../src/backend/authz/anonScopes.server.js';
import { anonymousPrincipal, principalForUser } from '../../src/backend/authz/principal.server.js';
import {
  authzEnforceMode,
  authzEnforceModes,
  noteAuthzRequest,
  setAuthzEnforceForTests,
  setAuthzShadowSink,
  type AuthzEnforceMode,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import {
  userHasGlobalScope,
  userHasScope,
  userHasSiteScope,
  userHasWorkScope,
} from '../../src/backend/scopes.helpers.server.js';
import { DEFAULT_SYSTEM_ROLE_SCOPES } from '../../src/backend/roles.server.js';
import {
  FIXTURE_SITES,
  FIXTURE_WORKS,
  PERSONAS,
  TEST_IDS,
  makeUser,
  testConfig,
  users,
  type FixtureUser,
} from '../../src/testing/index.js';
import { matrixChecks, type MatrixCheck } from './matrixChecks.js';
import { noteLoadedAuthzConfig } from '../../src/backend/authz/loadedConfig.server.js';

const HELPER_MODE: Record<MatrixCheck['helper'], 'work' | 'site' | 'general'> = {
  userHasWorkScope: 'work',
  userHasSiteScope: 'site',
  userHasScope: 'general',
};

/**
 * The mode a check follows is the one for the resource it asks about, whatever helper it goes
 * through: a site (a site-suffixed or site-named `userHasScope` too) the site mode, a work the work
 * mode, the platform the general mode.
 */
function modeFor(check: MatrixCheck, user: FixtureUser | undefined): 'work' | 'site' | 'general' {
  const kind = check.need(user).resource.kind;
  if (kind === 'site') return 'site';
  if (kind === 'work') return 'work';
  return HELPER_MODE[check.helper];
}

/** PERSONAS plus explicit and narrowed admins, and users holding raw site scopes. */
const SUBJECTS: { name: string; make(): FixtureUser | undefined }[] = [
  ...PERSONAS,
  { name: 'explicit-admin', make: users.explicitAdmin },
  { name: 'admin-without-jobs-read', make: () => users.systemAdminWithout(system.jobs.read) },
  { name: 'admin-without-system-admin', make: () => users.systemAdminWithout(system.admin) },
  { name: 'custom-role-site-list', make: () => users.customRole([site.list, site.read]) },
  {
    name: 'system-role-row-site-read',
    make: () =>
      makeUser({ system_scopes: [...DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER], site.read] }),
  },
];

const checks = matrixChecks();

function noConfig() {
  noteAuthzRequest(
    undefined,
    new Request(`${TEST_IDS.origin}/`),
    testConfig({ api: { authzShadow: 'off' } }),
  );
}

/** Every subject × every matrix check, as one answer list. */
function answers(): { label: string; answer: boolean }[] {
  const out: { label: string; answer: boolean }[] = [];
  for (const subject of SUBJECTS) {
    const user = subject.make();
    for (const check of checks) {
      out.push({ label: `${subject.name} ${check.label}`, answer: check.run(user) });
    }
  }
  return out;
}

function authorizeAnswer(check: MatrixCheck, user: FixtureUser | undefined): boolean {
  const need = check.need(user);
  const principal = user ? principalForUser(user) : anonymousPrincipal(currentAnonScopes());
  return decide(principal, need.scope, need.resource).allowed;
}

/** The answers with every mode `bypass`, set explicitly (today's code). */
function bypassAnswers() {
  setAuthzEnforceForTests({ work: 'bypass', site: 'bypass', general: 'bypass' });
  const out = answers();
  setAuthzEnforceForTests(null);
  return out;
}

/** In `modes`, every check of a helper set to `scopes` equals authorize(); every other is bypass. */
function expectModes(modes: Partial<Record<'work' | 'site' | 'general', AuthzEnforceMode>>) {
  const baseline = new Map(bypassAnswers().map(({ label, answer }) => [label, answer]));
  setAuthzEnforceForTests(modes);
  const wrong: string[] = [];
  for (const subject of SUBJECTS) {
    const user = subject.make();
    for (const check of checks) {
      const label = `${subject.name} ${check.label}`;
      const expected =
        modes[modeFor(check, user)] === 'scopes'
          ? authorizeAnswer(check, user)
          : baseline.get(label);
      if (check.run(user) !== expected) wrong.push(`${label}: expected ${expected}`);
    }
  }
  expect(wrong).toEqual([]);
}

beforeEach(() => {
  noConfig();
  setAuthzEnforceForTests(null);
});

afterEach(() => {
  setAuthzEnforceForTests(null);
  setAuthzShadowSink(null);
  noConfig();
});

describe('the modes', () => {
  test('a missing or unknown value reads bypass', () => {
    expect(authzEnforceModes({})).toEqual({ work: 'bypass', site: 'bypass', general: 'bypass' });
    expect(authzEnforceModes({ api: {} })).toEqual({
      work: 'bypass',
      site: 'bypass',
      general: 'bypass',
    });
    expect(
      authzEnforceModes({
        api: { authzEnforce: { work: 'SCOPES', site: 'enforce', general: 'scopes' } },
      }),
    ).toEqual({ work: 'bypass', site: 'bypass', general: 'scopes' });
    expect(authzEnforceModes({ api: { authzEnforce: 'scopes' } } as never)).toEqual({
      work: 'bypass',
      site: 'bypass',
      general: 'bypass',
    });
  });

  test('before the config is loaded every helper reads bypass', async () => {
    vi.resetModules();
    const fresh = await import('../../src/backend/authz/shadow.server.js');
    expect(['work', 'site', 'general'].map((h) => fresh.authzEnforceMode(h as never))).toEqual([
      'bypass',
      'bypass',
      'bypass',
    ]);
  });

  // The loaded config (getConfig notes it) decides, never the last request's config
  test("the loaded config's modes stand, whatever a request's config says, with the shadow off or on", () => {
    noteLoadedAuthzConfig(testConfig({ api: { authzEnforce: { work: 'scopes' } } } as never));
    for (const authzShadow of ['off', 'log'] as const) {
      noteAuthzRequest(
        users.user(),
        new Request(`${TEST_IDS.origin}/`),
        testConfig({ api: { authzShadow } } as never),
      );
      expect(authzEnforceMode('work')).toBe('scopes');
      expect(authzEnforceMode('site')).toBe('bypass');
      expect(authzEnforceMode('general')).toBe('bypass');
    }
    noteLoadedAuthzConfig(testConfig());
    expect(authzEnforceMode('work')).toBe('bypass');
    noteLoadedAuthzConfig(null);
  });

  test('setAuthzEnforceForTests wins over the config until it is cleared', () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(authzEnforceMode('general')).toBe('scopes');
    expect(authzEnforceMode('work')).toBe('bypass');
    setAuthzEnforceForTests(null);
    expect(authzEnforceMode('general')).toBe('bypass');
  });

  test('the schema has the key with bypass defaults', async () => {
    const { readFileSync } = await import('node:fs');
    const { fileURLToPath } = await import('node:url');
    const yaml = (await import('js-yaml')).default;
    const schema = yaml.load(
      readFileSync(
        fileURLToPath(new URL('../../../../.app-config.schema.yml', import.meta.url)),
        'utf8',
      ),
    ) as any;
    const key = schema.properties.api.properties.authzEnforce;
    expect(key.type).toBe('object');
    for (const helper of ['work', 'site', 'general']) {
      expect(key.properties[helper], helper).toMatchObject({
        type: 'string',
        enum: ['bypass', 'scopes'],
        default: 'bypass',
      });
    }
  });
});

describe('bypass (the default)', () => {
  test('with no config every helper answers as legacy for every PERSONAS user and every matrix check', () => {
    const none = answers();
    expect(none).toEqual(bypassAnswers());
    // legacy: the bypass is in force for both holders of system:admin
    for (const make of [users.systemAdmin, users.serviceAccount]) {
      const user = make();
      expect(checks.filter((check) => !check.run(user)).map((c) => c.label)).toEqual([]);
    }
  });

  test('ignoreSystemAdmin still opts an admin out of the two feature scopes', () => {
    const admin = users.explicitAdmin();
    for (const scope of [app.works.metadataExtract, app.works.webArticleGeneration]) {
      expect(userHasScope(admin, scope)).toBe(true);
      expect(userHasScope(admin, scope, undefined, { ignoreSystemAdmin: true })).toBe(false);
    }
  });
});

describe('scopes, one helper at a time and all three', () => {
  test('work: scopes — userHasWorkScope equals authorize; userHasSiteScope and userHasScope still legacy', () => {
    expectModes({ work: 'scopes' });
  });

  test('site: scopes — every check on a site (userHasSiteScope, and userHasScope on a site) equals authorize; the others still legacy', () => {
    expectModes({ site: 'scopes' });
  });

  test('general: scopes — userHasScope on the platform equals authorize; checks on a site or work still legacy', () => {
    expectModes({ general: 'scopes' });
  });

  test('all three scopes — every helper equals authorize', () => {
    expectModes({ work: 'scopes', site: 'scopes', general: 'scopes' });
  });

  // Mixed modes are consistent: a site-suffixed check follows the site mode and a
  // work-suffixed one the work mode, whatever helper it goes through
  test('every mix of modes: each check follows the mode of the resource it asks about', () => {
    for (const work of ['bypass', 'scopes'] as const) {
      for (const site of ['bypass', 'scopes'] as const) {
        for (const general of ['bypass', 'scopes'] as const) {
          expectModes({ work, site, general });
        }
      }
    }
  }, 30_000);

  test('a site-named or site-suffixed userHasScope follows the site mode, not the general one', () => {
    const admin = users.systemAdminWithout(site.read);
    const science = FIXTURE_SITES.science;
    setAuthzEnforceForTests({ site: 'bypass', general: 'scopes' });
    expect(userHasScope(admin, site.read, science.name)).toBe(true);
    setAuthzEnforceForTests({ site: 'scopes', general: 'bypass' });
    expect(userHasScope(admin, site.read, science.name)).toBe(false);
    const member = users.siteMember(science);
    setAuthzEnforceForTests({ site: 'scopes', general: 'bypass' });
    expect(userHasScope(member, `${site.read}:${science.name}`)).toBe(true);
  });

  test('switching back to bypass restores every legacy answer', () => {
    const before = bypassAnswers();
    setAuthzEnforceForTests({ work: 'scopes', site: 'scopes', general: 'scopes' });
    const enforced = answers();
    expect(enforced).not.toEqual(before);
    setAuthzEnforceForTests({ work: 'bypass', site: 'bypass', general: 'bypass' });
    expect(answers()).toEqual(before);
  });
});

describe('scopes mode, the admin rows', () => {
  beforeEach(() => setAuthzEnforceForTests({ work: 'scopes', site: 'scopes', general: 'scopes' }));

  test('scopes mode: explicitAdmin passes every scope in ADMIN_SYSTEM_SCOPES on every site and work', () => {
    const admin = users.explicitAdmin();
    const workScopes = new Set(flattenScopeTree(work.id));
    const failed: string[] = [];
    for (const scope of ADMIN_SYSTEM_SCOPES) {
      if (!userHasScope(admin, scope)) failed.push(`userHasScope ${scope}`);
      if (scope.startsWith('site:')) {
        for (const s of [FIXTURE_SITES.science, FIXTURE_SITES.other]) {
          if (!userHasSiteScope(admin, scope, s.id))
            failed.push(`userHasSiteScope ${scope} ${s.id}`);
          if (!userHasScope(admin, scope, s.name)) failed.push(`userHasScope ${scope} ${s.name}`);
        }
      }
      if (workScopes.has(scope)) {
        for (const w of [FIXTURE_WORKS.mine, FIXTURE_WORKS.other]) {
          if (!userHasWorkScope(admin, scope, w.id))
            failed.push(`userHasWorkScope ${scope} ${w.id}`);
        }
      }
    }
    expect(failed).toEqual([]);
  });

  test("scopes mode: systemAdminWithout('system:jobs:read') fails exactly userHasScope(system:jobs:read)", () => {
    const admin = users.systemAdminWithout(system.jobs.read);
    expect(ADMIN_SYSTEM_SCOPES.filter((scope) => !userHasScope(admin, scope))).toEqual([
      system.jobs.read,
    ]);
  });

  test('scopes mode: explicitAdmin fails app:works:metadata-extract with or without ignoreSystemAdmin', () => {
    const admin = users.explicitAdmin();
    for (const scope of [app.works.metadataExtract, app.works.webArticleGeneration]) {
      expect(userHasScope(admin, scope), scope).toBe(false);
      expect(userHasScope(admin, scope, undefined, { ignoreSystemAdmin: true }), scope).toBe(false);
    }
  });

  test('scopes mode: a custom role holding a scope gets it, with or without ignoreSystemAdmin', () => {
    const holder = users.customRole([app.works.metadataExtract]);
    expect(userHasScope(holder, app.works.metadataExtract)).toBe(true);
    expect(
      userHasScope(holder, app.works.metadataExtract, undefined, { ignoreSystemAdmin: true }),
    ).toBe(true);
  });

  test('scopes mode: the service account fails site:submissions:read', () => {
    const sa = users.serviceAccount();
    expect(userHasScope(sa, site.submissions.read, FIXTURE_SITES.science.name)).toBe(false);
    expect(userHasSiteScope(sa, site.submissions.read, FIXTURE_SITES.science.id)).toBe(false);
  });

  test('scopes mode: site and work role holders keep their answers', () => {
    const siteAdmin = users.siteAdmin();
    const owner = users.workOwner();
    expect(userHasSiteScope(siteAdmin, site.update, FIXTURE_SITES.science.id)).toBe(true);
    expect(userHasSiteScope(siteAdmin, site.update, FIXTURE_SITES.other.id)).toBe(false);
    expect(userHasScope(siteAdmin, site.update, FIXTURE_SITES.science.name)).toBe(true);
    expect(userHasWorkScope(owner, work.id.update, FIXTURE_WORKS.mine.id)).toBe(true);
    expect(userHasWorkScope(owner, work.id.update, FIXTURE_WORKS.other.id)).toBe(false);
  });

  test('scopes mode: the shadow still records the disagreement, with the bypass as legacy', () => {
    const found: AuthzShadowRecord[] = [];
    const admin = users.systemAdmin();
    noteAuthzRequest(admin, new Request(`${TEST_IDS.origin}/`), testConfig());
    setAuthzShadowSink((record) => found.push(record));
    setAuthzEnforceForTests({ work: 'scopes', site: 'scopes', general: 'scopes' });
    expect(userHasSiteScope(admin, site.update, FIXTURE_SITES.science.id)).toBe(false);
    expect(found).toEqual([
      expect.objectContaining({
        helper: 'userHasSiteScope',
        scope: site.update,
        legacy: true,
        authorize: false,
        reason: 'admin_bypass',
      }),
    ]);
  });
});

describe('userHasGlobalScope', () => {
  const kinds = ['site', 'work', 'job', 'platform'] as const;

  test('userHasGlobalScope in bypass: ADMIN with system:admin true; USER with a custom role holding raw site:list false', () => {
    for (const kind of kinds) {
      expect(userHasGlobalScope(users.systemAdmin(), [site.list], kind), kind).toBe(true);
      expect(userHasGlobalScope(users.explicitAdmin(), [site.list], kind), kind).toBe(true);
      expect(userHasGlobalScope(users.customRole([site.list]), [site.list], kind), kind).toBe(
        false,
      );
      expect(userHasGlobalScope(users.user(), [site.list], kind), kind).toBe(false);
      expect(userHasGlobalScope(undefined, [site.list], kind), kind).toBe(false);
    }
    // The scope decides, not the role
    expect(userHasGlobalScope(users.serviceAccount(), [site.list], 'site')).toBe(true);
    expect(userHasGlobalScope(users.systemAdminWithout(system.admin), [site.list], 'site')).toBe(
      false,
    );
  });

  test('userHasGlobalScope in scopes: the same custom-role user true; explicitAdmin true; USER false', () => {
    setAuthzEnforceForTests({ site: 'scopes' });
    expect(userHasGlobalScope(users.customRole([site.list]), [site.list], 'site')).toBe(true);
    expect(userHasGlobalScope(users.explicitAdmin(), [site.list], 'site')).toBe(true);
    expect(userHasGlobalScope(users.user(), [site.list], 'site')).toBe(false);
    // any of the scopes; none means no
    expect(userHasGlobalScope(users.customRole([site.read]), [site.list, site.read], 'site')).toBe(
      true,
    );
    expect(userHasGlobalScope(users.explicitAdmin(), [], 'site')).toBe(false);
    // a site role is not a grant on every site
    expect(userHasGlobalScope(users.siteAdmin(), [site.list], 'site')).toBe(false);
    // system:admin alone grants nothing else
    expect(userHasGlobalScope(users.systemAdmin(), [site.list], 'site')).toBe(false);
  });

  test('each kind follows its helper: site → site, work → work, job and platform → general', () => {
    const holder = users.customRole([work.id.read, site.read, app.dashboard.feature]);
    setAuthzEnforceForTests({ work: 'scopes' });
    expect(userHasGlobalScope(holder, [work.id.read], 'work')).toBe(true);
    expect(userHasGlobalScope(holder, [site.read], 'site')).toBe(false);
    setAuthzEnforceForTests({ site: 'scopes' });
    expect(userHasGlobalScope(holder, [site.read], 'site')).toBe(true);
    expect(userHasGlobalScope(holder, [work.id.read], 'work')).toBe(false);
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(userHasGlobalScope(holder, [app.dashboard.feature], 'platform')).toBe(true);
    expect(userHasGlobalScope(users.explicitAdmin(), [system.jobs.read], 'job')).toBe(true);
    expect(userHasGlobalScope(holder, [site.read], 'site')).toBe(false);
  });

  test('the shadow records a disagreement under the helper name userHasGlobalScope', () => {
    const found: AuthzShadowRecord[] = [];
    const holder = users.customRole([site.list]);
    noteAuthzRequest(holder, new Request(`${TEST_IDS.origin}/`), testConfig());
    setAuthzShadowSink((record) => found.push(record));
    expect(userHasGlobalScope(holder, [site.list], 'site')).toBe(false);
    expect(found).toEqual([
      expect.objectContaining({
        helper: 'userHasGlobalScope',
        scope: site.list,
        resource: { kind: 'site', id: '' },
        legacy: false,
        authorize: true,
        reason: 'custom_role_all_grant',
      }),
    ]);
  });
});
