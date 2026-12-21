/**
 * System scopes. `system:admin` opens the System area and is the admin bypass. The rest gate one
 * System screen, action or admin-only power each, checked beside the admin gate
 * (`withAppSystemContext`); held only by ADMIN (`ADMIN_ONLY_SCOPES`).
 */
export const system = {
  admin: 'system:admin',
  /** System → Users; `manage` changes a user's system role. */
  users: { read: 'system:users:read', manage: 'system:users:manage' },
  /** System → Roles; `manage` creates, edits and deletes custom roles. */
  roles: { read: 'system:roles:read', manage: 'system:roles:manage' },
  /** Edits and resets the scopes of a system role. */
  systemRoles: { manage: 'system:system-roles:manage' },
  /** System → Submissions and its date repairs. */
  submissions: { manage: 'system:submissions:manage' },
  /** Adds and removes a work's users from System → Submissions. */
  works: { users: { manage: 'system:works:users:manage' } },
  /** System → Storage; `manage` writes to storage and the CDN references. */
  storage: { read: 'system:storage:read', manage: 'system:storage:manage' },
  /** System → Migrate and its repairs. */
  migrate: { run: 'system:migrate:run' },
  /** System → Email Test. */
  email: { test: 'system:email:test' },
  /** System → Services and its connection test. */
  services: { test: 'system:services:test' },
  /** System → Jobs; `manage` dispatches, drains and configures the job queue. */
  jobs: { read: 'system:jobs:read', manage: 'system:jobs:manage' },
  /** System → Cron; `manage` creates, runs and configures cron jobs. */
  cron: { read: 'system:cron:read', manage: 'system:cron:manage' },
  /** System → Database: the TLS state of this server's own database connection. Read-only. */
  database: { read: 'system:database:read' },
  /** System → Design. */
  design: { read: 'system:design:read' },
  /** System → Analytics Dashboards; `manage` edits them. */
  analytics: { read: 'system:analytics:read', manage: 'system:analytics:manage' },
  /** System → CSP Reports; `manage` deletes them. */
  cspReports: { read: 'system:csp-reports:read', manage: 'system:csp-reports:manage' },
  /**
   * System → Compute Hubs; `manage` edits the registry of hubs and which sites may use each, and
   * switches compute on for a site (Site → Settings).
   */
  computeHubs: { read: 'system:compute-hubs:read', manage: 'system:compute-hubs:manage' },
  /** System → Peers; `manage` adds, activates, tests and removes the SCMS instances this one trusts. */
  peers: { read: 'system:peers:read', manage: 'system:peers:manage' },
  /** Unpublish or make private despite a live DOI; bind, unlink or reset a Crossref role. */
  doi: { overrideLock: 'system:doi:override-lock', roles: { manage: 'system:doi:roles:manage' } },
  /** A site's own DOI prefix flag. */
  sites: { doiPrefix: { manage: 'system:sites:doi-prefix:manage' } },
};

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
  compute: {
    read: 'site:compute:read',
    update: 'site:compute:update',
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
  /** Stage and commit files through `POST /v1/uploads/stage` and `/v1/uploads/commit`. */
  uploads: { create: 'app:uploads:create' },
  /** Create a DNS router through `POST /v1/routers`. */
  routers: { create: 'app:routers:create' },
  /** Search all users by name or email (`POST /app/search/users`). */
  users: { search: 'app:users:search' },
  /** Send a help request to support (`POST /app/request-help`). */
  help: { request: 'app:help:request' },
  /**
   * The editor; system admins only. Nothing asks for it since the alpha Editor page was
   * removed: it is kept for the next editor.
   */
  editor: { feature: 'app:editor:feature' },
  /**
   * Leaves the holder's events out of analytics (read by `trackEvent`, checked
   * without the bypass). Held by ADMIN only, so SYSTEM_SERVICE events are still sent.
   */
  analytics: { exclude: 'app:analytics:exclude' },
  works: {
    feature: 'app:works:feature', // UI level feature flag
    upload: 'app:works:upload',
    /**
     * Start a draft work in the app: the `create-new-draft` intent of `/app/works` and the site
     * upload options. Held by every role that held `work:create` before USER was given it.
     */
    createDraft: 'app:works:create-draft',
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

/**
 * Jobs: the user who invoked a job (`jobOwnerGrants`), and the job's own token, may
 * read and update it. `job:read` and `job:update` are never held through a role
 * (`ROLE_UNHOLDABLE_SCOPES`).
 */
export const job = {
  read: 'job:read',
  update: 'job:update',
  /** Create a job of a type over `POST /v1/jobs`: `job:create:<type>` (`jobCreateScope`). */
  create: { cliCheck: 'job:create:cli-check' },
};

/**
 * Worker-only scopes. Carried only by job and cron tokens; no role holds them
 * (`ROLE_UNHOLDABLE_SCOPE_PREFIXES`). The `machine:` prefix keeps them out of the `work:` and
 * `site:` namespaces the scope helpers and role tables read.
 */
export const machine = {
  workVersionFilesWrite: 'machine:work-versions:files:write',
  workVersionContainsWrite: 'machine:work-versions:contains:write',
  uploadsStage: 'machine:uploads:stage',
  uploadsCommit: 'machine:uploads:commit',
  submissionStatusWrite: 'machine:submissions:status:write',
  checkRunPdfStoredWrite: 'machine:check-runs:pdf-stored:write',
  endpointsInvoke: 'machine:endpoints:invoke',
};

export const scopes = { system, site, work, app, job, machine };

/**
 * Scope prefixes no role may hold: `machine:*` is carried only by job and cron tokens. Role
 * readers drop them, the role editors do not offer them and the role save actions refuse them.
 */
export const ROLE_UNHOLDABLE_SCOPE_PREFIXES: readonly string[] = Object.freeze(['machine:']);

/**
 * Exact scopes no role may hold: a job's invoker gets `job:read` and `job:update` from
 * `jobOwnerGrants`, and the job's own token carries them. Other `job:` scopes, such
 * as `job:create:*`, are ordinary role scopes.
 */
export const ROLE_UNHOLDABLE_SCOPES: readonly string[] = Object.freeze([job.read, job.update]);

/** Whether no role may hold `scope`. */
export function isRoleUnholdableScope(scope: string): boolean {
  return (
    ROLE_UNHOLDABLE_SCOPES.includes(scope) ||
    ROLE_UNHOLDABLE_SCOPE_PREFIXES.some((prefix) => scope.startsWith(prefix))
  );
}

/**
 * `site:` and `work:` scopes: never held by the ANON role, as a raw one on a system role is an
 * all grant. The role readers drop them, and the System Roles editor and its save refuse them.
 */
export function isAnonUnholdableScope(scope: string): boolean {
  return scope.startsWith('site:') || scope.startsWith('work:');
}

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
 * Legacy scope name → canonical name. Extension scopes start with `ext:`; these were
 * named before that rule. Both the scope being checked and the scopes a user holds are made
 * canonical, so a check for either name passes for a holder of either name.
 */
export const SCOPE_ALIASES: Readonly<Record<string, string>> = {
  'samples:read': 'ext:samples:read',
  'samples:ingest': 'ext:samples:ingest',
  'samples:curate': 'ext:samples:curate',
  'demo:compliance:read': 'ext:compliance:read',
  'demo:compliance:admin': 'ext:compliance:admin',
};

/** The canonical name of a scope: its alias target, or the scope itself. */
export function canonicalScope(scope: string): string {
  return Object.prototype.hasOwnProperty.call(SCOPE_ALIASES, scope) ? SCOPE_ALIASES[scope] : scope;
}

/** Each scope's canonical name, once each, in first-seen order. */
export function canonicalScopes(list: string[]): string[] {
  return Array.from(new Set(list.map(canonicalScope)));
}

/** Every leaf of a scope tree, once each, sorted. */
export function flattenScopeTree(tree: ScopeTree): string[] {
  const leaves = new Set<string>();
  const walk = (node: ScopeTree) => {
    for (const value of Object.values(node)) {
      if (typeof value === 'string') leaves.add(value);
      else walk(value);
    }
  };
  walk(tree);
  return Array.from(leaves).sort();
}

/** The server's mode for a question about one site (`api.authzEnforce.site`). */
export type SiteScopeMode = 'bypass' | 'scopes';

/**
 * What the browser knows about a user's scopes: the flat list (`getUserScopesSet`), the DTO's
 * `admin_bypass` and `site_mode`.
 */
export type ScopeHolder = { scopes?: string[]; admin_bypass?: boolean; site_mode?: SiteScopeMode };

/**
 * The client's mirror of the server check.
 *
 * A site: scope asked with `siteName` is the site screens' question, `userHasSiteScope` on that
 * site, answered in the server's site mode (`user.site_mode`; missing reads bypass):
 * - bypass: true when the list holds `${scope}:${siteName}` (a role on that site), or system:admin
 *   (the site bypass; without `site_mode` the DTO's `admin_bypass` decides). A raw
 *   site scope in the list (from a system or custom role) counts on no site, as on the server.
 * - scopes: true when the list holds `${scope}:${siteName}` or the raw scope (an all grant).
 *
 * Any other question is `userHasScope` on the platform: true when the list holds the scope raw, or
 * when `admin_bypass` is true (the general mode is bypass and the user holds system:admin). Holding
 * system:admin in the list is not itself a bypass: the server decides that, through the modes.
 */
export function clientHasScope(
  user: ScopeHolder | null | undefined,
  scope: string,
  opts: { siteName?: string } = {},
): boolean {
  if (!user) return false;
  const held = user.scopes ?? [];
  if (opts.siteName && scope.startsWith('site:')) {
    if (held.includes(`${scope}:${opts.siteName}`)) return true;
    if (user.site_mode === 'scopes') return held.includes(scope);
    return user.site_mode === 'bypass' ? held.includes(system.admin) : user.admin_bypass === true;
  }
  if (user.admin_bypass === true) return true;
  return held.includes(scope);
}

/** A flat scope list, or what the browser knows; a bare list has no admin_bypass. */
export function toScopeHolder(user: ScopeHolder | string[]): ScopeHolder {
  return Array.isArray(user) ? { scopes: user } : user;
}

/**
 * Clientside function to check if a user has any of the scopes included in the list
 * this can include a mix of system scopes or site scopes.
 *
 * @deprecated Use `clientHasScope` with the user's `admin_bypass`.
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
