/* eslint-disable import/no-extraneous-dependencies */
/**
 * Every System screen and each of its actions ask for their own scope, in addition to the admin
 * gate.
 *
 * A loader asks through `withAppSystemContext(args, [<screen scope>], <opts>)`; an action
 * calls `withAppSystemContext(args, [], <opts>)` and then `requireScopes` for its intent
 * (unknown intents keep their 400). The wrapper is mocked here to check only the scopes it is given
 * (its admin half is pinned in scms-server's tests/auth/withAppSystemContext.test.ts);
 * `requireScopes` is the built one.
 *
 * The user is an ADMIN whose row holds every one of these scopes but one, and not `system:admin`,
 * so nothing passes through the bypass: the handler must refuse exactly when its scope is the one
 * missing (403, or the redirect it answers with). With the scope held, the gate passes and a
 * sentinel thrown right after it stops the handler before any database call.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { redirect } from 'react-router';
import { SystemRole } from '@curvenote/scms-db';
import { app, flattenScopeTree, site, system } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';
import { setAuthzEnforceForTests } from '@curvenote/scms-server';
import { makeUser, routeCtx, users, type FixtureUser } from '@curvenote/scms-server/testing';

class ReachedTheGate extends Error {}

const state = vi.hoisted(() => ({
  user: undefined as unknown,
  stopAt: undefined as string | undefined,
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return {
    ...actual,
    withAppSystemContext: vi.fn(
      async (_args: unknown, scopes: string[], opts?: { redirectTo?: string }) => {
        if (!actual.userHasScopes(state.user as FixtureUser, scopes)) {
          if (opts?.redirectTo) throw redirect(opts.redirectTo);
          throw new Response(null, { status: 403 });
        }
        if (state.stopAt && scopes.includes(state.stopAt)) throw new ReachedTheGate();
        return routeCtx({ user: state.user as FixtureUser });
      },
    ),
    requireScopes: vi.fn((user: unknown, scopes: string[], opts?: { redirectTo?: string }) => {
      actual.requireScopes(user as FixtureUser, scopes, opts);
      if (state.stopAt && scopes.includes(state.stopAt)) throw new ReachedTheGate();
    }),
  };
});

/** Every scope a System screen or action asks for. */
const GATED = [...flattenScopeTree(system).filter((scope) => scope !== system.admin), site.create];

/** An ADMIN holding every gated scope but `missing`, and not system:admin (no bypass). */
function holderWithout(missing?: string) {
  return makeUser({
    system_role: SystemRole.ADMIN,
    system_scopes: GATED.filter((scope) => scope !== missing),
  });
}

type Handler = (args: any) => Promise<unknown>;
type RouteModule = { loader?: Handler; action?: Handler };

const MODULES: Record<string, () => Promise<RouteModule>> = {
  Users: () => import('./system.users/route'),
  Roles: () => import('./system.roles/route'),
  'Add Site': () => import('./route.system.add-site'),
  Submissions: () => import('./system.submissions/route'),
  Storage: () => import('./route.system.storage'),
  Migrate: () => import('./system.migrate/route'),
  'Email Test': () => import('./system.email-test/route'),
  Services: () => import('./system.services/route'),
  Jobs: () => import('./system.jobs/route'),
  Cron: () => import('./system.cron/route'),
  Database: () => import('./system.database/route'),
  Design: () => import('./system.design/route'),
  'Analytics Dashboards': () => import('./system.analytics-dashboards/route'),
  'CSP Reports': () => import('./system.csp-reports/route'),
  'Compute Hubs': () => import('./system.compute-hubs/route'),
  Peers: () => import('./system.peers/route'),
};

const PATHS: Record<string, string> = {
  Users: '/app/system/users',
  Roles: '/app/system/roles',
  'Add Site': '/app/system/add-site',
  Submissions: '/app/system/submissions',
  Storage: '/app/system/storage',
  Migrate: '/app/system/migrate',
  'Email Test': '/app/system/email-test',
  Services: '/app/system/services',
  Jobs: '/app/system/jobs',
  Cron: '/app/system/cron',
  Database: '/app/system/database',
  Design: '/app/system/design',
  'Analytics Dashboards': '/app/system/analytics-dashboards',
  'CSP Reports': '/app/system/csp-reports',
  'Compute Hubs': '/app/system/compute-hubs',
  Peers: '/app/system/peers',
};

/** The form field each screen's action switches on. */
const INTENT_FIELD: Record<string, string> = {
  Users: 'intent',
  Roles: 'intent',
  Submissions: 'formAction',
  Storage: 'action',
  'Email Test': 'intent',
  Services: 'intent',
  Jobs: 'intent',
  Cron: 'intent',
  'Analytics Dashboards': 'intent',
  'CSP Reports': 'intent',
  'Compute Hubs': 'intent',
  Peers: 'intent',
};

type Row = {
  screen: string;
  handler: 'loader' | 'action';
  intent?: string;
  scope: string;
  /** How a refusal is answered: 403, or a redirect to /app. */
  deny: 403 | 302;
};

const loader = (screen: string, scope: string, deny: 403 | 302 = 403): Row => ({
  screen,
  handler: 'loader',
  scope,
  deny,
});
const intents = (screen: string, names: string[], scope: string, deny: 403 | 302 = 403): Row[] =>
  names.map((intent) => ({ screen, handler: 'action', intent, scope, deny }));

const ROWS: Row[] = [
  loader('Users', system.users.read, 302),
  ...intents('Users', ['updateSystemRole'], system.users.manage, 302),
  loader('Roles', system.roles.read),
  ...intents('Roles', ['create', 'update', 'delete'], system.roles.manage),
  ...intents('Roles', ['system-role-update', 'system-role-delete'], system.systemRoles.manage),
  { screen: 'Add Site', handler: 'action', scope: site.create, deny: 403 },
  loader('Submissions', system.submissions.manage),
  ...intents(
    'Submissions',
    ['date-published-from-work', 'date-published-from-version'],
    system.submissions.manage,
  ),
  ...intents('Submissions', ['add-work-user', 'remove-work-user'], system.works.users.manage),
  loader('Storage', system.storage.read),
  ...intents('Storage', ['query-by-key'], system.storage.read),
  ...intents(
    'Storage',
    ['manage-submissions', 'publish-to-cdn', 'update-cdn-reference'],
    system.storage.manage,
  ),
  loader('Migrate', system.migrate.run, 302),
  loader('Email Test', system.email.test),
  ...intents('Email Test', ['preview', 'send-templated'], system.email.test),
  loader('Services', system.services.test, 302),
  ...intents('Services', ['checks-relay-test-connection'], system.services.test),
  loader('Jobs', system.jobs.read),
  ...intents('Jobs', ['poll-job'], system.jobs.read),
  ...intents(
    'Jobs',
    [
      'dispatch-loopback',
      'drain-now',
      'redispatch-queued-job',
      'update-endpoint',
      'push-secret',
      'pause-drain',
      'resume-drain',
    ],
    system.jobs.manage,
  ),
  loader('Cron', system.cron.read),
  ...intents(
    'Cron',
    [
      'create',
      'toggle',
      'run-now',
      'delete',
      'update-endpoint',
      'push-secret',
      'cutover-drain-backup',
      'restore-drain-backup',
    ],
    system.cron.manage,
  ),
  loader('Database', system.database.read, 302),
  loader('Design', system.design.read),
  loader('Analytics Dashboards', system.analytics.read, 302),
  ...intents('Analytics Dashboards', ['create', 'update', 'delete'], system.analytics.manage),
  loader('CSP Reports', system.cspReports.read, 302),
  ...intents('CSP Reports', ['delete-one', 'clear-all'], system.cspReports.manage),
  loader('Compute Hubs', system.computeHubs.read, 302),
  ...intents(
    'Compute Hubs',
    ['check-health', 'create', 'update', 'delete', 'add-site', 'remove-site'],
    system.computeHubs.manage,
  ),
  loader('Peers', system.peers.read, 302),
  ...intents('Peers', ['add', 'set-status', 'remove', 'test-connection'], system.peers.manage),
];

function argsFor(row: Row) {
  const url = `http://localhost${PATHS[row.screen]}`;
  if (row.handler === 'loader') {
    return { request: new Request(url), params: {}, context: {} };
  }
  const body = new FormData();
  if (row.intent) body.set(INTENT_FIELD[row.screen], row.intent);
  return { request: new Request(url, { method: 'POST', body }), params: {}, context: {} };
}

async function outcome(row: Row): Promise<unknown> {
  const mod = await MODULES[row.screen]();
  const handler = mod[row.handler];
  if (!handler) throw new Error(`${row.screen} has no ${row.handler}`);
  try {
    return await handler(argsFor(row) as any);
  } catch (thrown) {
    return thrown;
  }
}

const title = (row: Row) =>
  `${row.screen} ${row.handler === 'loader' ? 'loader' : (row.intent ?? 'action')} needs ${row.scope}`;

describe('System screens and actions each ask for their scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.stopAt = undefined;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  test('every scope that gates a route has a row', () => {
    const rowScopes = new Set(ROWS.map((row) => row.scope));
    // the three DOI powers gate ee/sites and the DOI lock, not a System route
    const notRoutes = [
      system.doi.overrideLock,
      system.doi.roles.manage,
      system.sites.doiPrefix.manage,
    ];
    expect(GATED.filter((scope) => !rowScopes.has(scope) && !notRoutes.includes(scope))).toEqual(
      [],
    );
  });

  test.each(ROWS.map((row) => [title(row), row] as const))('%s', async (_title, row) => {
    // refused: the one scope missing
    state.user = holderWithout(row.scope);
    state.stopAt = row.scope;
    const refused = await outcome(row);
    expect(refused, 'refused with its scope missing').toBeInstanceOf(Response);
    expect((refused as Response).status).toBe(row.deny);
    if (row.deny === 302) expect((refused as Response).headers.get('Location')).toBe('/app');

    // allowed: every scope held, and the handler goes past its gate
    state.user = holderWithout(undefined);
    state.stopAt = row.scope;
    const allowed = await outcome(row);
    expect(allowed, 'passes its gate with the scope held').toBeInstanceOf(ReachedTheGate);
  });

  test('an action with an unknown intent still answers 400, not a refusal', async () => {
    state.user = holderWithout(undefined);
    for (const screen of ['Users', 'Roles', 'Email Test', 'Jobs', 'Cron']) {
      const result = await outcome({
        screen,
        handler: 'action',
        intent: 'not-an-intent',
        scope: '',
        deny: 403,
      });
      expect(result, screen).not.toBeInstanceOf(Response);
      expect((result as { init?: { status?: number } }).init?.status, screen).toBe(400);
    }
  });
});

describe('With general: scopes, an admin without one scope loses exactly its rows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.stopAt = undefined;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => setAuthzEnforceForTests(null));

  const scopesGated = Array.from(new Set(ROWS.map((row) => row.scope)));

  test.each(scopesGated)(
    'users.systemAdminWithout(%s): only its rows are refused',
    async (missing) => {
      // bypass (the default): system:admin passes every row, the missing scope included
      state.user = users.systemAdminWithout(missing);
      for (const row of ROWS.filter((r) => r.scope === missing)) {
        state.stopAt = row.scope;
        expect(await outcome(row), `${title(row)} under bypass`).toBeInstanceOf(ReachedTheGate);
      }

      setAuthzEnforceForTests({ general: 'scopes' });
      for (const row of ROWS) {
        state.user = users.systemAdminWithout(missing);
        state.stopAt = row.scope;
        const result = await outcome(row);
        if (row.scope === missing) {
          expect(result, title(row)).toBeInstanceOf(Response);
          expect((result as Response).status, title(row)).toBe(row.deny);
        } else {
          expect(result, title(row)).toBeInstanceOf(ReachedTheGate);
        }
      }
    },
  );

  test('users.explicitAdmin() passes every row with general: scopes', async () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    for (const row of ROWS) {
      state.user = users.explicitAdmin();
      state.stopAt = row.scope;
      expect(await outcome(row), title(row)).toBeInstanceOf(ReachedTheGate);
    }
  });
});
