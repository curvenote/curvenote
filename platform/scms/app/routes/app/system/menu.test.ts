/* eslint-disable import/no-extraneous-dependencies */
/**
 * The System layout stays on `system:admin`; each item of its submenu
 * carries the read scope of the screen it opens (Add Site: `site:create`), and the layout drops an
 * item whose scope the user lacks. Under the bypass a system admin sees every item, as today.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { site, system } from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';
import { routeCtx, users, type FixtureUser } from '@curvenote/scms-server/testing';

const state = vi.hoisted(() => ({
  user: undefined as unknown,
  refused: undefined as string | undefined,
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return {
    ...actual,
    withAppAdminContext: vi.fn(async (args: { request: Request }) =>
      routeCtx({ user: state.user as FixtureUser, request: args.request }),
    ),
    userHasScope: vi.fn((user: FixtureUser, scope: string) =>
      scope === state.refused ? false : actual.userHasScope(user, scope),
    ),
  };
});

vi.mock('../../../extensions/client', () => ({ extensions: [] }));

const { buildMenu } = await import('./menu');
const { loader } = await import('./route');

/** Each System screen's read scope, by menu item name. */
const SCREEN_SCOPES: Record<string, string> = {
  'system.users': system.users.read,
  'admin.roles': system.roles.read,
  'admin.new-site': site.create,
  'admin.submissions': system.submissions.manage,
  'admin.storage': system.storage.read,
  'admin.migrate': system.migrate.run,
  'admin.email-test': system.email.test,
  'admin.services': system.services.test,
  'admin.jobs': system.jobs.read,
  'admin.cron': system.cron.read,
  'admin.database': system.database.read,
  'admin.peers': system.peers.read,
  'admin.compute-hubs': system.computeHubs.read,
  'admin.design': system.design.read,
  'admin.analytics-dashboards': system.analytics.read,
  'admin.csp-reports': system.cspReports.read,
};

type Item = { name: string; requiredScope?: string };

function items(menu: { menus: Item[] }[]): Item[] {
  return menu.flatMap((section) => section.menus);
}

async function menuFor(user: FixtureUser) {
  state.user = user;
  const result = (await loader({
    request: new Request('http://localhost/app/system/users'),
    params: {},
    context: {},
  } as any)) as { menu: { menus: Item[] }[] };
  return items(result.menu).map((item) => item.name);
}

describe('System submenu scopes', () => {
  beforeEach(() => {
    state.refused = undefined;
  });

  test("each menu item carries its screen's read scope", () => {
    const byName = Object.fromEntries(
      items(buildMenu('/app/system')).map((item) => [item.name, item.requiredScope]),
    );
    expect(byName).toEqual(SCREEN_SCOPES);
  });

  test('a system admin sees every item, through the bypass', async () => {
    expect(await menuFor(users.systemAdmin())).toEqual(Object.keys(SCREEN_SCOPES));
  });

  test('the layout hides an item whose scope the user lacks', async () => {
    state.refused = system.jobs.read;
    const names = await menuFor(users.systemAdmin());
    expect(names).not.toContain('admin.jobs');
    expect(names).toEqual(Object.keys(SCREEN_SCOPES).filter((name) => name !== 'admin.jobs'));
  });
});
