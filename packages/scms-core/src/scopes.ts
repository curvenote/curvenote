export const system = { admin: 'system:admin' };

export const site = {
  create: 'site:create',
  list: 'site:list',
  read: 'site:read',
  update: 'site:update',
  details: 'site:details', // App only scope
  domains: {
    list: 'site:domains:list',
    create: 'site:domains:create',
    delete: 'site:domains:delete',
    update: 'site:domains:update',
  },
  analytics: {
    read: 'site:analytics:read',
    list: 'site:analytics:list',
  },
  submissions: {
    list: 'site:submissions:list',
    read: 'site:submissions:read',
    create: 'site:submissions:create',
    update: 'site:submissions:update',
    delete: 'site:submissions:delete',
    versions: {
      create: 'site:submissions:versions:create',
    },
  },
  publishing: 'site:submissions:publishing',
  kinds: {
    list: 'site:kinds:list',
    read: 'site:kinds:read',
    create: 'site:kinds:create',
    update: 'site:kinds:update',
    delete: 'site:kinds:delete',
  },
  collections: {
    list: 'site:collections:list',
    read: 'site:collections:read',
    create: 'site:collections:create',
    update: 'site:collections:update',
    delete: 'site:collections:delete',
  },
  tags: {
    list: 'site:tags:list',
    read: 'site:tags:read',
    create: 'site:tags:create',
    update: 'site:tags:update',
    delete: 'site:tags:delete',
  },
  doi: {
    read: 'site:doi:read',
    register: 'site:doi:register',
    configure: 'site:doi:configure',
  },
  forms: {
    list: 'site:forms:list',
    read: 'site:forms:read',
    create: 'site:forms:create',
    update: 'site:forms:update',
    delete: 'site:forms:delete',
  },
  users: {
    list: 'site:users:list',
    read: 'site:users',
    create: 'site:users:create',
    update: 'site:users:update',
    delete: 'site:users:delete',
    admin: 'site:users:admin',
  },
  serviceAccount: {
    list: 'site:service-account:list',
    read: 'site:service-account:read',
    create: 'site:service-account:create',
    delete: 'site:service-account:delete',
    tokens: {
      create: 'site:service-account:tokens:create',
      delete: 'site:service-account:tokens:delete',
    },
  },
};

export const work = {
  create: 'work:create',
  list: 'work:list',
  id: {
    read: 'work:read',
    update: 'work:update',
    /** Archive or unarchive the work. Owners, and system admins as for every work scope. */
    archive: 'work:archive',
    delete: 'work:delete',
    submissions: {
      list: 'work:submissions:list',
      read: 'work:submissions:read',
      create: 'work:submissions:create',
      update: 'work:submissions:update',
      delete: 'work:submissions:delete',
      submit: 'work:submissions:submit',
      versions: {
        create: 'work:submissions:versions:create',
      },
    },
    users: {
      read: 'work:users:read',
      update: 'work:users:update',
    },
    checks: {
      read: 'work:checks:read',
      dispatch: 'work:checks:dispatch',
    },
  },
};

// app wide feature based scopes, to be expanded in the future
export const app = {
  dashboard: {
    feature: 'app:dashboard:feature',
  },
  settings: {
    feature: 'app:settings:feature',
    account: {
      read: 'app:settings:account:read',
      update: 'app:settings:account:update',
    },
    linkedAccounts: {
      read: 'app:settings:linked-accounts:read',
      manage: 'app:settings:linked-accounts:manage',
    },
    emails: {
      read: 'app:settings:emails:read',
      update: 'app:settings:emails:update',
    },
    tokens: {
      read: 'app:settings:tokens:read',
      manage: 'app:settings:tokens:manage',
    },
  },
  sites: {
    feature: 'app:sites:feature',
    read: 'app:sites:read',
    request: 'app:sites:request',
    doi: {
      feature: 'app:sites:doi:feature',
    },
  },
  platform: { admin: 'app:platform:admin' },
  works: {
    feature: 'app:works:feature', // UI level feature flag
    upload: 'app:works:upload',
    submitToSite: 'app:works:submit-to-site',
    checks: {
      feature: 'app:works:checks:feature',
    },
    /** Shows archiving: the Archive menu, the Archived badges and the archive timeline entries. */
    archive: {
      feature: 'app:works:archive:feature',
    },
    export: 'app:works:export',
    metadataExtract: 'app:works:metadata-extract',
    webArticlePreview: 'app:works:web-article-preview',
    webArticleGeneration: 'app:works:web-article-generation',
    componentExtract: 'app:works:component-extract',
  },
};

export const scopes = { system, site, work, app };

/**
 * Recursive tree of scope strings. Matches the shape of the exported
 * `system`/`site`/`work`/`app` objects: leaves are scope string literals and
 * branches are nested groupings. Extensions advertise which scopes they
 * implement by exporting a (usually partial) tree of this shape; by
 * convention every leaf must start with the `ext:` prefix so extension
 * scopes are disjoint from the platform's core namespaces.
 */
export type ScopeTree = { [key: string]: string | ScopeTree };

/**
 * Clientside function to check if a user has any of the scopes included in the list
 * this can include a mix of system scopes or site scopes.
 *
 * @param userScopes
 * @param requestedScopes
 * @returns
 */
export function clientCheckSiteScopes(
  userScopes: string[],
  requestedScopes: string[],
  siteName: string,
): boolean {
  if (userScopes.includes(system.admin)) return true;
  const siteScopes = requestedScopes
    .filter((scope) => scope.startsWith('site:'))
    .map((s) => `${s}:${siteName}`);
  const otherScopes = requestedScopes.filter((scope) => !scope.startsWith('site:'));
  const userScopeSet = new Set(userScopes);
  return [...otherScopes, ...siteScopes].some((scope) => userScopeSet.has(scope));
}

/**
 * Takes the user scopes convenience array and returns a list of site names that
 * the user has at least one scope on.
 *
 */
export function clientGetUserSiteNames(userScopes: string[]): string[] | null {
  const siteNames = Array.from(
    new Set(
      userScopes
        .filter((scope) => scope.startsWith('site:'))
        .map((scope) => {
          const parts = scope.split(':');
          return parts[parts.length - 1];
        })
        .filter((i): i is string => !!i),
    ),
  );
  return siteNames.length > 0 ? siteNames : null;
}
