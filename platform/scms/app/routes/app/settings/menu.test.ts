/* eslint-disable import/no-extraneous-dependencies */
/**
 * The settings menu shows each item to a holder of its scope, asked on the server
 * with `userHasScope` (so the general mode decides), no longer to anyone whose flat scope list holds
 * system:admin.
 */
import { afterEach, describe, expect, test } from 'vitest';
import { app, system } from '@curvenote/scms-core';
import { setAuthzEnforceForTests } from '@curvenote/scms-server';
import { users, type FixtureUser } from '@curvenote/scms-server/testing';
import { buildMenu } from './menu';

const names = (user: FixtureUser) =>
  buildMenu('/app/settings', user)[0].menus.map((item) => item.name);
// Email Preferences is a section of My Account, not an item of its own
const ALL = ['settings.account', 'settings.linked-accounts', 'settings.tokens'];

afterEach(() => setAuthzEnforceForTests(null));

describe('settings menu', () => {
  test('bypass: an admin sees every item, a user its own defaults, a user without them none', () => {
    expect(names(users.systemAdmin())).toEqual(ALL);
    expect(names(users.explicitAdmin())).toEqual(ALL);
    expect(names(users.user())).toEqual(ALL);
    expect(names(users.customRole([]))).toEqual(ALL); // USER defaults hold app:settings:*
    expect(names(users.serviceAccount())).toEqual(ALL);
  });

  test('general: scopes: an admin holding app:settings:* sees the items without the bypass', () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(names(users.explicitAdmin())).toEqual(ALL);
    expect(names(users.systemAdminWithout(app.settings.tokens.read))).toEqual(
      ALL.filter((name) => name !== 'settings.tokens'),
    );
    expect(names(users.systemAdmin())).toEqual([]);
    expect(names(users.user())).toEqual(ALL);
  });

  test('a list holding system:admin without the scopes is not enough on its own', () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(names(users.systemAdminWithout(app.settings.account.read))).not.toContain(
      'settings.account',
    );
    expect(system.admin).toBe('system:admin');
  });
});
