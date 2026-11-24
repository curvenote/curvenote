// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { scopes } from '../../scopes.js';
import { userMenuSettings } from './userMenuItems.js';

/**
 * The user menu shows each settings item with `clientHasScope`, so an admin sees an item
 * through the bypass only while the server reports `admin_bypass`, and otherwise by holding it.
 */
const ALL_SETTINGS = [
  scopes.app.settings.account.read,
  scopes.app.settings.linkedAccounts.read,
  scopes.app.settings.tokens.read,
  scopes.app.settings.emails.read,
];
const everything = {
  canSeeAccount: true,
  canSeeLinkedAccounts: true,
  canSeeTokens: true,
  canSeeEmails: true,
  hasAnySettings: true,
};
const nothing = {
  canSeeAccount: false,
  canSeeLinkedAccounts: false,
  canSeeTokens: false,
  canSeeEmails: false,
  hasAnySettings: false,
};

describe('userMenuSettings', () => {
  it('an admin in bypass mode sees every item', () => {
    expect(userMenuSettings({ scopes: [scopes.system.admin], admin_bypass: true })).toEqual(
      everything,
    );
  });

  it('an admin holding app:settings:* sees the items without the bypass', () => {
    expect(
      userMenuSettings({ scopes: [scopes.system.admin, ...ALL_SETTINGS], admin_bypass: false }),
    ).toEqual(everything);
  });

  it('system:admin alone, without admin_bypass, shows nothing', () => {
    expect(userMenuSettings({ scopes: [scopes.system.admin], admin_bypass: false })).toEqual(
      nothing,
    );
  });

  it('a user sees exactly the items it holds', () => {
    expect(userMenuSettings({ scopes: [scopes.app.settings.tokens.read] })).toEqual({
      ...nothing,
      canSeeTokens: true,
      hasAnySettings: true,
    });
    expect(userMenuSettings({ scopes: [] })).toEqual(nothing);
  });
});
