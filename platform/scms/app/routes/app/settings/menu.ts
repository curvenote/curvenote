import type { ServerSideMenuContents } from '@curvenote/scms-core';
import { scopes } from '@curvenote/scms-core';
import { userHasScope, type UserWithRolesDBO } from '@curvenote/scms-server';

/** Each item for a holder of its scope, asked on the server, so the general mode decides. */
export function buildMenu(basePath: string, user: UserWithRolesDBO): ServerSideMenuContents {
  const hasScope = (scope: string) => userHasScope(user, scope);

  const menus: ServerSideMenuContents[number]['menus'] = [];

  if (hasScope(scopes.app.settings.account.read)) {
    menus.push({
      name: 'settings.account',
      label: 'My Account',
      url: `${basePath}/account`,
    });
  }

  if (hasScope(scopes.app.settings.linkedAccounts.read)) {
    menus.push({
      name: 'settings.linked-accounts',
      label: 'Linked Accounts',
      url: `${basePath}/linked-accounts`,
    });
  }

  if (hasScope(scopes.app.settings.tokens.read)) {
    menus.push({
      name: 'settings.tokens',
      label: 'API tokens',
      url: `${basePath}/tokens`,
    });
  }

  // Email Preferences is a section of My Account now, not an item of its own here. Its old
  // address, `${basePath}/emails`, redirects to that section.

  return [
    {
      sectionName: '',
      menus,
    },
  ];
}
