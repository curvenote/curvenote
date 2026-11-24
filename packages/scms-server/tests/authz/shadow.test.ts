/* eslint-disable import/no-extraneous-dependencies */
/**
 * The shadow beside `userHasScope`, `userHasSiteScope` and `userHasWorkScope`.
 *
 * Each helper returns exactly what it returned before; with `api.authzShadow: log` the same call
 * is also decided by `authorize()` over the user's grants, and a disagreement is recorded with a
 * reason. With `off` (the schema default) nothing is built and nothing is recorded. The mode, the
 * service account and the route come from `noteAuthzRequest`, which `Context`'s user setters call,
 * and are kept per user object: a user no Context noted is not shadowed.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { format } from 'node:util';
import yaml from 'js-yaml';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { app, site, system, work } from '@curvenote/scms-core/server';

vi.mock('../../src/backend/authz/principal.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return { ...actual, principalForUser: vi.fn(actual.principalForUser) };
});

import { principalForUser } from '../../src/backend/authz/principal.server.js';
import {
  AUTHZ_SHADOW_DEDUPE_MS,
  AUTHZ_SHADOW_TAG,
  authzShadowMode,
  noteAuthzRequest,
  setAuthzShadowSink,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import {
  userHasScope,
  userHasScopes,
  userHasSiteScope,
  userHasSiteScopes,
  userHasWorkScope,
} from '../../src/backend/scopes.helpers.server.js';
import {
  FIXTURE_SITES,
  FIXTURE_WORKS,
  PERSONAS,
  makeUser,
  serializeArgs,
  testConfig,
  users,
  TEST_IDS,
} from '../../src/testing/index.js';
import { SiteRole } from '@curvenote/scms-db';
import { matrixChecks } from './matrixChecks.js';

const science = FIXTURE_SITES.science;
const mine = FIXTURE_WORKS.mine;
const builder = vi.mocked(principalForUser);

let records: AuthzShadowRecord[] = [];
let consoleSpies: ReturnType<typeof vi.spyOn>[] = [];

let currentMode: 'off' | 'log' | undefined = 'off';

function useMode(mode: 'off' | 'log' | undefined) {
  currentMode = mode;
}

/** As `Context`'s user setter does: notes the user for a request, with the current mode. */
function seen<T extends object>(user: T, path = '/'): T {
  noteAuthzRequest(
    user,
    new Request(`${TEST_IDS.origin}${path}`),
    testConfig({ api: { authzShadow: currentMode } }),
  );
  return user;
}

function shadowConsoleLines() {
  return consoleSpies
    .flatMap((spy) => spy.mock.calls)
    .filter((call) => call[0] === AUTHZ_SHADOW_TAG || String(call[0]).startsWith(AUTHZ_SHADOW_TAG));
}

beforeEach(() => {
  records = [];
  setAuthzShadowSink((record) => records.push(record));
  // Back to the real principalForUser, with its calls cleared.
  builder.mockReset();
  consoleSpies = (['info', 'warn', 'error', 'log'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(() => undefined),
  );
});

afterEach(() => {
  setAuthzShadowSink(null);
  useMode('off');
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the flag', () => {
  test('authzShadowMode: missing or unknown is off', () => {
    expect(authzShadowMode({})).toBe('off');
    expect(authzShadowMode({ api: {} })).toBe('off');
    expect(authzShadowMode({ api: { authzShadow: 'enforce' } })).toBe('off');
    expect(authzShadowMode({ api: { authzShadow: 'off' } })).toBe('off');
    expect(authzShadowMode({ api: { authzShadow: 'log' } })).toBe('log');
  });

  test('the schema default is off; the SCMS test config and testConfig() set log', () => {
    const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
    const schema = yaml.load(
      readFileSync(here('../../../../.app-config.schema.yml'), 'utf8'),
    ) as any;
    const key = schema.properties.api.properties.authzShadow;
    expect(key).toMatchObject({ type: 'string', enum: ['off', 'log'], default: 'off' });

    const scmsTest = yaml.load(
      readFileSync(here('../../../../platform/scms/.app-config.test.yml'), 'utf8'),
    ) as any;
    expect(scmsTest.api.authzShadow).toBe('log');

    expect(testConfig().api.authzShadow).toBe('log');
  });
});

describe('off', () => {
  test('off: builds no principal and records nothing', () => {
    for (const mode of ['off', undefined] as const) {
      useMode(mode);
      const admin = seen(users.systemAdmin());
      expect(userHasSiteScope(admin, site.read, science.id)).toBe(true);
      expect(userHasWorkScope(admin, work.id.read, mine.id)).toBe(true);
      expect(userHasScope(admin, app.works.feature)).toBe(true);
      expect(userHasSiteScope(seen(users.customRole([site.read])), site.read, science.id)).toBe(
        false,
      );
    }
    expect(builder).not.toHaveBeenCalled();
    expect(records).toEqual([]);
    expect(shadowConsoleLines()).toEqual([]);
  });
});

describe('log', () => {
  beforeEach(() => useMode('log'));

  test('log: an agreement records nothing', () => {
    expect(userHasSiteScope(seen(users.siteAdmin()), site.update, science.id)).toBe(true);
    expect(userHasSiteScope(seen(users.siteMember()), site.update, science.id)).toBe(false);
    expect(userHasScope(seen(users.user()), app.works.feature)).toBe(true);
    expect(userHasWorkScope(seen(users.workOwner()), work.id.read, mine.id)).toBe(true);
    expect(builder).toHaveBeenCalled();
    expect(records).toEqual([]);
  });

  test('admin bypass: userHasSiteScope(systemAdmin, site:read, science) returns true and records admin_bypass', () => {
    const admin = seen(users.systemAdmin());
    expect(userHasSiteScope(admin, site.read, science.id)).toBe(true);
    expect(records).toEqual([
      {
        helper: 'userHasSiteScope',
        route: { method: 'GET', path: '/' },
        principal: 'user',
        user_id: admin.id,
        system_role: 'ADMIN',
        scope: site.read,
        resource: { kind: 'site', id: science.id },
        legacy: true,
        authorize: false,
        reason: 'admin_bypass',
        suppressed: 0,
      },
    ]);
  });

  test('admin bypass: userHasWorkScope(systemAdmin, work:read, mine) returns true and records admin_bypass', () => {
    const admin = seen(users.systemAdmin());
    expect(userHasWorkScope(admin, work.id.read, mine.id)).toBe(true);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      helper: 'userHasWorkScope',
      scope: work.id.read,
      resource: { kind: 'work', id: mine.id },
      legacy: true,
      authorize: false,
      reason: 'admin_bypass',
    });
  });

  test('admin bypass: userHasScope(systemAdmin, app:works:feature) returns true and records admin_bypass', () => {
    const admin = seen(users.systemAdmin());
    expect(userHasScope(admin, app.works.feature)).toBe(true);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      helper: 'userHasScope',
      scope: app.works.feature,
      resource: { kind: 'platform' },
      legacy: true,
      authorize: false,
      reason: 'admin_bypass',
    });
  });

  test('system:admin itself agrees (the grant reaches system:admin on the platform)', () => {
    expect(userHasScope(seen(users.systemAdmin()), system.admin)).toBe(true);
    expect(records).toEqual([]);
  });

  test('service account: records service_account, not admin_bypass', () => {
    const sa = seen(users.serviceAccount());
    expect(userHasSiteScope(sa, site.submissions.update, science.id)).toBe(true);
    expect(userHasWorkScope(sa, work.id.update, mine.id)).toBe(true);
    expect(records.map((r) => r.reason)).toEqual(['service_account', 'service_account']);
    expect(records[0]).toMatchObject({
      user_id: TEST_IDS.serviceAccount,
      system_role: 'SYSTEM_SERVICE',
    });
  });

  test('a system admin that is not the configured service account is admin_bypass', () => {
    const sa = users.serviceAccount();
    noteAuthzRequest(
      sa,
      new Request(`${TEST_IDS.origin}/`),
      testConfig({
        api: { authzShadow: 'log', submissionsServiceAccount: { id: 'someone-else' } },
      }),
    );
    expect(userHasSiteScope(sa, site.read, science.id)).toBe(true);
    expect(records.map((r) => r.reason)).toEqual(['admin_bypass']);
  });

  test('a custom role holding raw site:read makes userHasSiteScope false and authorize true, recorded as custom_role_all_grant', () => {
    const user = seen(users.customRole([site.read]));
    expect(userHasSiteScope(user, site.read, science.id)).toBe(false);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      helper: 'userHasSiteScope',
      legacy: false,
      authorize: true,
      reason: 'custom_role_all_grant',
    });
  });

  test('a SystemRoleScope row holding raw work:read is recorded as system_role_all_grant', () => {
    const user = seen(makeUser({ system_scopes: [work.id.read] }));
    expect(userHasWorkScope(user, work.id.read, mine.id)).toBe(false);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      helper: 'userHasWorkScope',
      legacy: false,
      authorize: true,
      reason: 'system_role_all_grant',
    });
  });

  test('ignoreSystemAdmin with no other grant: both refuse, no record', () => {
    expect(
      userHasScope(seen(users.systemAdmin()), site.read, undefined, { ignoreSystemAdmin: true }),
    ).toBe(false);
    expect(
      userHasScope(seen(users.systemAdmin()), app.works.feature, undefined, {
        ignoreSystemAdmin: true,
      }),
    ).toBe(false);
    expect(records).toEqual([]);
  });

  test('anonymous: no user, both refuse, no record', () => {
    expect(userHasScope(undefined, app.works.feature)).toBe(false);
    expect(userHasSiteScope(undefined, site.read, science.id)).toBe(false);
    expect(userHasWorkScope(undefined, work.id.read, mine.id)).toBe(false);
    expect(records).toEqual([]);
  });

  test('userHasScopes and userHasSiteScopes check through the singular helpers, once per scope', () => {
    const admin = seen(users.systemAdmin());
    expect(userHasScopes(admin, [app.works.feature, app.sites.feature])).toBe(true);
    expect(userHasSiteScopes(admin, [site.read, site.update], science.id)).toBe(true);
    expect(records.map((r) => `${r.helper} ${r.scope}`)).toEqual([
      `userHasScope ${app.works.feature}`,
      `userHasScope ${app.sites.feature}`,
      `userHasSiteScope ${site.read}`,
      `userHasSiteScope ${site.update}`,
    ]);
  });

  test('the record holds the pathname only', () => {
    const admin = users.systemAdmin();
    noteAuthzRequest(
      admin,
      new Request(`${TEST_IDS.origin}/app/x?token=abc&preview=p`, {
        headers: { Authorization: 'Bearer t' },
      }),
      testConfig({ api: { authzShadow: 'log' } }),
    );
    expect(userHasSiteScope(admin, site.read, science.id)).toBe(true);
    expect(records).toHaveLength(1);
    expect(records[0].route).toEqual({ method: 'GET', path: '/app/x' });
    const serialized = JSON.stringify(records[0]);
    for (const banned of ['abc', 'preview', 'Bearer', admin.email as string, 'display_name']) {
      expect(serialized).not.toContain(banned);
    }
  });

  test('a user object that no Context noted is not shadowed', () => {
    const noted = seen(users.systemAdmin(), '/app/seen');
    const unseen = { ...noted };
    expect(userHasSiteScope(unseen, site.read, science.id)).toBe(true);
    expect(builder).not.toHaveBeenCalled();
    expect(records).toEqual([]);
  });

  test('without a sink, a disagreement is one console.info line: the tag and the record as one-line JSON', () => {
    setAuthzShadowSink(null);
    expect(userHasSiteScope(seen(users.systemAdmin()), site.read, science.id)).toBe(true);
    const lines = shadowConsoleLines();
    expect(lines).toHaveLength(1);
    const infoCalls = (consoleSpies[0] as any).mock.calls;
    expect(infoCalls).toHaveLength(1);
    expect(infoCalls[0]).toHaveLength(2);
    expect(infoCalls[0][0]).toBe(AUTHZ_SHADOW_TAG);
    expect(typeof infoCalls[0][1]).toBe('string');
    expect(infoCalls[0][1]).not.toContain('\n');
    expect(JSON.parse(infoCalls[0][1])).toMatchObject({ reason: 'admin_bypass', scope: site.read });
  });

  test('a record is one line of JSON after the tag, as the e2e collector reads it from stdout', () => {
    setAuthzShadowSink(null);
    expect(userHasSiteScope(seen(users.systemAdmin()), site.read, science.id)).toBe(true);
    const infoCalls = (consoleSpies[0] as any).mock.calls;
    expect(infoCalls).toHaveLength(1);
    // what console.info writes: its arguments formatted and joined, then one newline
    const line = format(...(infoCalls[0] as [unknown, ...unknown[]]));
    expect(line).not.toMatch(/[\r\n]/);
    expect(line.startsWith(`${AUTHZ_SHADOW_TAG} {`)).toBe(true);
    const record = JSON.parse(line.slice(`${AUTHZ_SHADOW_TAG} `.length));
    expect(record).toMatchObject({ reason: 'admin_bypass', scope: site.read, suppressed: 0 });
  });

  test('info: a scope or id holding a line break stays on the one line', () => {
    setAuthzShadowSink(null);
    const admin = seen(users.systemAdmin());
    userHasSiteScope(admin, 'site:update\n[authz-shadow] fake', 'x\r\ny');
    const infoCalls = (consoleSpies[0] as any).mock.calls;
    expect(infoCalls).toHaveLength(1);
    expect(infoCalls[0][1]).not.toMatch(/[\r\n]/);
  });

  test('a throwing sink or principal builder never changes the answer and never throws', () => {
    setAuthzShadowSink(() => {
      throw new Error('sink is broken');
    });
    const admin = seen(users.systemAdmin());
    expect(() => userHasSiteScope(admin, site.read, science.id)).not.toThrow();
    expect(userHasSiteScope(admin, site.update, science.id)).toBe(true);
    expect(userHasWorkScope(admin, work.id.read, mine.id)).toBe(true);

    builder.mockImplementation(() => {
      throw new Error('builder is broken');
    });
    expect(userHasScope(admin, app.works.feature)).toBe(true);
    expect(userHasSiteScope(seen(users.siteAdmin()), site.update, science.id)).toBe(true);
    expect(userHasSiteScope(seen(users.customRole([site.read])), site.read, science.id)).toBe(
      false,
    );
    expect(userHasWorkScope(seen(users.user()), work.id.read, mine.id)).toBe(false);

    const errors = shadowConsoleLines().filter((call) => serializeArgs(call).includes('error'));
    expect(errors).toHaveLength(1);
    expect(shadowConsoleLines()).toHaveLength(1);
  });

  test('dedupe: the same disagreement twice in 10 minutes emits once, then again with suppressed: 1', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-14T12:00:00Z'));
    expect(AUTHZ_SHADOW_DEDUPE_MS).toBe(600_000);
    const admin = seen(users.systemAdmin());
    userHasSiteScope(admin, site.read, science.id);
    vi.advanceTimersByTime(60_000);
    userHasSiteScope(admin, site.read, science.id);
    expect(records).toHaveLength(1);
    expect(records[0].suppressed).toBe(0);

    // A different disagreement is not held back.
    userHasSiteScope(admin, site.update, science.id);
    expect(records).toHaveLength(2);

    vi.advanceTimersByTime(AUTHZ_SHADOW_DEDUPE_MS);
    userHasSiteScope(admin, site.read, science.id);
    expect(records).toHaveLength(3);
    expect(records[2]).toMatchObject({ scope: site.read, suppressed: 1 });
  });

  // About 0.2 s on a laptop; the bound is loose because a shared CI runner has taken over 1 s
  test('1,000 helper calls for a user with 20 site roles in log mode take under 5 s', () => {
    const sites = Array.from({ length: 20 }, (_, i) => ({ id: `site-${i}`, name: `site${i}` }));
    const user = seen(
      makeUser({ site_roles: sites.map((s) => ({ site: s, role: SiteRole.MEMBER })) }),
    );
    const admin = seen(users.systemAdmin());
    const start = performance.now();
    for (let i = 0; i < 1000; i += 1) {
      const s = sites[i % 20];
      userHasSiteScope(i % 2 ? user : admin, site.read, s.id);
      userHasScope(user, site.update, s.name);
    }
    expect(performance.now() - start).toBeLessThan(5000);
  });
});

describe('no behaviour change', () => {
  test('answers are identical with the shadow on and off', () => {
    const checks = matrixChecks();
    const sweep = () =>
      PERSONAS.map((persona) => {
        const made = persona.make();
        const user = made && seen(made);
        return checks.map((check) => `${persona.name} ${check.label} ${check.run(user)}`);
      }).flat();
    useMode('off');
    const off = sweep();
    useMode('log');
    const on = sweep();
    expect(on).toEqual(off);
    expect(on.length).toBe(PERSONAS.length * checks.length);
    expect(records.length).toBeGreaterThan(0);
  });
});

describe('building the need never throws into the request', () => {
  beforeEach(() => useMode('log'));

  test('a non-string scope for a system admin and for no user returns the legacy answer', () => {
    const admin = seen(users.systemAdmin());
    const bad = 42 as unknown as string;
    expect(() => userHasScope(admin, bad)).not.toThrow();
    expect(userHasScope(admin, bad)).toBe(true);
    expect(userHasScope(admin, bad, science.name)).toBe(true);
    expect(userHasScope(undefined, bad)).toBe(false);
    expect(userHasSiteScope(admin, bad, science.id)).toBe(true);
    expect(userHasWorkScope(admin, bad, mine.id)).toBe(true);
  });
});

describe('the mode and service account belong to the request that noted the user', () => {
  test('a later request with the shadow off does not turn it off for an earlier request', () => {
    const a = users.systemAdmin();
    noteAuthzRequest(
      a,
      new Request(`${TEST_IDS.origin}/a`),
      testConfig({ api: { authzShadow: 'log' } }),
    );
    noteAuthzRequest(
      users.user(),
      new Request(`${TEST_IDS.origin}/b`),
      testConfig({ api: { authzShadow: 'off' } }),
    );
    expect(userHasSiteScope(a, site.update, science.id)).toBe(true);
    expect(records).toHaveLength(1);
  });

  test('a later request with the shadow on does not turn it on for an earlier request', () => {
    const a = users.systemAdmin();
    noteAuthzRequest(
      a,
      new Request(`${TEST_IDS.origin}/a`),
      testConfig({ api: { authzShadow: 'off' } }),
    );
    noteAuthzRequest(
      users.user(),
      new Request(`${TEST_IDS.origin}/b`),
      testConfig({ api: { authzShadow: 'log' } }),
    );
    expect(userHasSiteScope(a, site.update, science.id)).toBe(true);
    expect(records).toEqual([]);
  });

  test("the service account is the one named by the user's own request config", () => {
    const sa = users.serviceAccount();
    noteAuthzRequest(
      sa,
      new Request(`${TEST_IDS.origin}/a`),
      testConfig({ api: { authzShadow: 'log', submissionsServiceAccount: { id: sa.id } } }),
    );
    noteAuthzRequest(
      users.user(),
      new Request(`${TEST_IDS.origin}/b`),
      testConfig({
        api: { authzShadow: 'log', submissionsServiceAccount: { id: 'someone-else' } },
      }),
    );
    expect(userHasSiteScope(sa, site.read, science.id)).toBe(true);
    expect(records.map((r) => r.reason)).toEqual(['service_account']);
  });
});

describe('the record names the route pattern, or a redacted path', () => {
  const cfg = () => testConfig({ api: { authzShadow: 'log' } });

  test('the route pattern when the request has one', () => {
    const admin = users.systemAdmin();
    noteAuthzRequest(admin, new Request(`${TEST_IDS.origin}/v1/works/${mine.id}`), cfg(), {
      routePattern: '/v1/works/:workId',
    });
    userHasSiteScope(admin, site.read, science.id);
    expect(records[0].route).toEqual({ method: 'GET', path: '/v1/works/:workId' });
  });

  test.each([
    ['/v1/magic/AbCdEfGhIjKlMnOpQrStUvWxYz012345/claim', '/v1/magic/:id/claim'],
    ['/v1/works/0b0f6a2c-4f7e-4b8e-9d1a-2f7f1c2e3d4a/versions', '/v1/works/:id/versions'],
    ['/v1/jobs/job-123456789', '/v1/jobs/:id'],
    ['/app/sites/science/submissions', '/app/sites/science/submissions'],
  ])('without a pattern, %s is logged as %s', (path, logged) => {
    const admin = users.systemAdmin();
    noteAuthzRequest(admin, new Request(`${TEST_IDS.origin}${path}`), cfg());
    userHasSiteScope(admin, site.read, science.id);
    expect(records[0].route).toEqual({ method: 'GET', path: logged });
  });

  // Allow-list entries match by route, so a disagreement on another route is its own record
  test('dedupe keys on the route: 3,000 requests on one route pattern emit one record, another pattern its own', () => {
    for (let i = 0; i < 3000; i += 1) {
      // One admin (one id) across 3,000 requests, each its own user object as Context makes it
      const admin = { ...users.systemAdmin(), id: 'admin-1' };
      noteAuthzRequest(admin, new Request(`${TEST_IDS.origin}/v1/works/w${i}`), cfg(), {
        routePattern: '/v1/works/:workId',
      });
      userHasWorkScope(admin, work.id.read, mine.id);
    }
    expect(records).toHaveLength(1);
    const admin = { ...users.systemAdmin(), id: 'admin-1' };
    noteAuthzRequest(admin, new Request(`${TEST_IDS.origin}/app/works/x`), cfg(), {
      routePattern: '/app/works/:workId',
    });
    userHasWorkScope(admin, work.id.read, mine.id);
    expect(records.map((r) => r.route?.path)).toEqual(['/v1/works/:workId', '/app/works/:workId']);
  });
});
