/**
 * Who holds each core scope that no built-in role holds.
 *
 * Every leaf of the core scope tree (`scopes` in `@curvenote/scms-core`) is held by a built-in role
 * (a system role's code default, a site role or a work role) or is in exactly one list here; the
 * guard `tests/authz/scopeCoverage.test.ts` keeps it so. The ADMIN scope list
 * (`ADMIN_SYSTEM_SCOPES`) is below, with the scopes not for admins.
 *
 * Pure: imports only scope constants and the extension groups' data file.
 */
import { app, job, site, system, work } from '@curvenote/scms-core/server';
import extensionAdminScopes from './extensionAdminScopes.json';

/**
 * Reached today only through the system admin bypass. Each with the place it is checked, or
 * 'unused'. No role is given one here.
 */
export const ADMIN_ONLY_SCOPES: Readonly<Record<string, string>> = {
  [site.create]: 'EE/routes/sites/route.tsx create-site, check-site-name, canCreateSite',
  [site.forms.list]: 'EE/routes/$siteName.forms loader; EE/routes/$siteName/menu.server.ts',
  [site.forms.read]: 'EE/routes/$siteName.forms.$formName loader',
  [site.forms.create]: 'EE/routes/$siteName.forms action and actionHelpers.server.ts',
  [site.forms.update]: 'EE/routes/$siteName.forms.$formName action and actionHelpers.server.ts',
  [site.forms.delete]:
    'EE/routes/$siteName.forms and $siteName.forms.$formName actions and actionHelpers.server.ts',
  [site.users.create]: 'unused',
  [work.id.delete]: 'unused',
  [app.sites.read]: 'unused',
  [app.works.componentExtract]: 'unused',
  // Each System screen, action and admin-only power, beside the admin gate
  [system.users.read]: 'R/app/system.users loader; System menu',
  [system.users.manage]: 'R/app/system.users updateSystemRole',
  [system.roles.read]: 'R/app/system.roles loader; System menu',
  [system.roles.manage]: 'R/app/system.roles create, update, delete',
  [system.systemRoles.manage]: 'R/app/system.roles system-role-update, system-role-delete',
  [system.submissions.manage]:
    'R/app/system.submissions loader, site lookup, date-published-from-work, date-published-from-version; System menu',
  [system.works.users.manage]: 'R/app/system.submissions add-work-user, remove-work-user',
  [system.storage.read]: 'R/app/route.system.storage loader, query-by-key; System menu',
  [system.storage.manage]:
    'R/app/route.system.storage manage-submissions, publish-to-cdn, update-cdn-reference',
  [system.migrate.run]: 'R/app/system.migrate loader; System menu',
  [system.email.test]: 'R/app/system.email-test loader, preview, send-templated; System menu',
  [system.services.test]: 'R/app/system.services loader and its connection test; System menu',
  [system.jobs.read]: 'R/app/system.jobs loader, poll-job; System menu',
  [system.jobs.manage]:
    'R/app/system.jobs dispatch-loopback, drain-now, redispatch-queued-job, update-endpoint, push-secret, pause-drain, resume-drain',
  [system.cron.read]: 'R/app/system.cron loader; System menu',
  [system.cron.manage]:
    'R/app/system.cron create, toggle, run-now, delete, update-endpoint, push-secret, cutover-drain-backup, restore-drain-backup',
  [system.database.read]: 'R/app/system.database loader; System menu',
  [system.design.read]: 'R/app/system.design loader; System menu',
  [system.analytics.read]: 'R/app/system.analytics-dashboards loader; System menu',
  [system.analytics.manage]: 'R/app/system.analytics-dashboards create, update, delete',
  [system.cspReports.read]: 'R/app/system.csp-reports loader; System menu',
  [system.cspReports.manage]: 'R/app/system.csp-reports delete-one, clear-all',
  [system.computeHubs.read]: 'R/app/system.compute-hubs loader; System menu',
  [system.computeHubs.manage]:
    "R/app/system.compute-hubs check-health, create, update, delete, add-site, remove-site; the computeEnabled switch in a site's settings (ee/sites $siteName.advanced)",
  [system.peers.read]: 'R/app/system.peers loader; System menu',
  [system.peers.manage]: 'R/app/system.peers add, set-status, remove, test-connection',
  [system.doi.overrideLock]:
    'S/jobs/liveDoi.server.ts canOverrideLiveDoiLock; EE/routes/$siteName.advanced loader and site privacy',
  [system.doi.roles.manage]:
    'EE/backend/doi/role.server.ts through DoiActor.canManageDoiRoles; EE/routes/$siteName.doi loader',
  [system.sites.doiPrefix.manage]:
    'EE/routes/$siteName.advanced/doiFlag.server.ts and the Advanced loader',
  // The alpha Editor page it gated is gone; kept for the next editor
  [app.editor.feature]: 'unused',
  // Checked without the bypass, so the service account's events are sent
  [app.analytics.exclude]:
    'S/context.server.ts trackEvent ignoreAdmin; C/utils/analytics.ts usePingEvent ignoreAdmin',
};

/**
 * Granted only by custom roles: the feature flag roles in `prisma/feature-flag-roles.mts`
 * and the seed's `platform-admin` role (`prisma/seed.mts`).
 */
export const CUSTOM_ROLE_SCOPES: readonly string[] = [
  app.platform.admin,
  app.sites.doi.feature,
  app.works.upload,
  // New Work and the site upload options: the my-works-preview role (and SERVICE's default)
  app.works.createDraft,
  app.works.submitToSite,
  app.works.checks.feature,
  app.works.archive.feature,
  app.works.export,
  app.works.metadataExtract,
  app.works.webArticlePreview,
  app.works.webArticleGeneration,
];

/** Granted on one resource by owning it (`jobOwnerGrants`). Held by no role by design. */
export const RESOURCE_GRANT_SCOPES: readonly string[] = [job.read, job.update];

/** Carried only by job and cron tokens. Held by no role by design. */
export const TOKEN_ONLY_PREFIXES: readonly string[] = ['machine:'];

/**
 * Core scopes an ADMIN holds, each as an `all` grant. Written as references to the scope
 * constants, never built by flattening a tree, so a new scope reaches ADMIN only when someone adds
 * it here (the guard `tests/authz/adminScopes.test.ts` fails until it is here or in
 * `NOT_FOR_ADMIN_SCOPES`). 130 entries.
 */
export const CORE_ADMIN_SCOPES: readonly string[] = Object.freeze([
  // system (30): system:admin and the system screens' scopes
  system.admin,
  system.users.read,
  system.users.manage,
  system.roles.read,
  system.roles.manage,
  system.systemRoles.manage,
  system.submissions.manage,
  system.works.users.manage,
  system.storage.read,
  system.storage.manage,
  system.migrate.run,
  system.email.test,
  system.services.test,
  system.jobs.read,
  system.jobs.manage,
  system.cron.read,
  system.cron.manage,
  system.database.read,
  system.design.read,
  system.analytics.read,
  system.analytics.manage,
  system.cspReports.read,
  system.cspReports.manage,
  system.computeHubs.read,
  system.computeHubs.manage,
  system.peers.read,
  system.peers.manage,
  system.doi.overrideLock,
  system.doi.roles.manage,
  system.sites.doiPrefix.manage,
  // site (55): every leaf of `site`, including site:create, site:forms:* and site:users:create
  site.create,
  site.list,
  site.read,
  site.update,
  site.details,
  site.domains.list,
  site.domains.create,
  site.domains.delete,
  site.domains.update,
  site.analytics.read,
  site.analytics.list,
  site.submissions.list,
  site.submissions.read,
  site.submissions.create,
  site.submissions.update,
  site.submissions.delete,
  site.submissions.versions.create,
  site.publishing,
  site.kinds.list,
  site.kinds.read,
  site.kinds.create,
  site.kinds.update,
  site.kinds.delete,
  site.collections.list,
  site.collections.read,
  site.collections.create,
  site.collections.update,
  site.collections.delete,
  site.tags.list,
  site.tags.read,
  site.tags.create,
  site.tags.update,
  site.tags.delete,
  site.compute.read,
  site.compute.update,
  site.doi.read,
  site.doi.register,
  site.doi.configure,
  site.forms.list,
  site.forms.read,
  site.forms.create,
  site.forms.update,
  site.forms.delete,
  site.users.list,
  site.users.read,
  site.users.create,
  site.users.update,
  site.users.delete,
  site.users.admin,
  site.serviceAccount.list,
  site.serviceAccount.read,
  site.serviceAccount.create,
  site.serviceAccount.delete,
  site.serviceAccount.tokens.create,
  site.serviceAccount.tokens.delete,
  // work (17): work:create, work:list and every leaf of work.id, including work:delete
  work.create,
  work.list,
  work.id.read,
  work.id.update,
  work.id.archive,
  work.id.delete,
  work.id.submissions.list,
  work.id.submissions.read,
  work.id.submissions.create,
  work.id.submissions.update,
  work.id.submissions.delete,
  work.id.submissions.submit,
  work.id.submissions.versions.create,
  work.id.users.read,
  work.id.users.update,
  work.id.checks.read,
  work.id.checks.dispatch,
  // app (30): every leaf of `app` but the two opt-outs (NOT_FOR_ADMIN_SCOPES)
  app.dashboard.feature,
  app.settings.feature,
  app.settings.account.read,
  app.settings.account.update,
  app.settings.linkedAccounts.read,
  app.settings.linkedAccounts.manage,
  app.settings.emails.read,
  app.settings.emails.update,
  app.settings.tokens.read,
  app.settings.tokens.manage,
  app.sites.feature,
  app.sites.read,
  app.sites.request,
  app.sites.doi.feature,
  app.platform.admin,
  app.uploads.create,
  app.routers.create,
  app.users.search,
  app.help.request,
  app.editor.feature,
  app.analytics.exclude,
  app.works.feature,
  app.works.upload,
  app.works.createDraft,
  app.works.submitToSite,
  app.works.checks.feature,
  app.works.archive.feature,
  app.works.export,
  app.works.webArticlePreview,
  app.works.componentExtract,
  // job (1): job:create:cli-check (job:read and job:update are role-unholdable: NOT_FOR_ADMIN_SCOPES)
  job.create.cliCheck,
]);

/**
 * Extension scopes an ADMIN holds, by extension directory under `extensions`. Core cannot import
 * an extension's constants, so they are literal strings, kept in a data file; the platform guard
 * `tests/guards/admin-scopes.test.ts` checks each group against what its extension registers when
 * the extension is present. 5 entries.
 */
export const EXTENSION_ADMIN_SCOPES: Readonly<Record<string, readonly string[]>> = Object.freeze(
  Object.fromEntries(
    Object.entries(extensionAdminScopes as Record<string, string[]>).map(([dir, list]) => [
      dir,
      Object.freeze([...list]),
    ]),
  ),
);

/**
 * The explicit ADMIN list: the core scopes, then the extension groups, sorted and
 * unique. Each is an `all` grant; nothing here is a wildcard or a prefix. 138 entries;
 * `job:read` and `job:update` are left out, since no role may hold them. It is ADMIN's default,
 * and the stored row holds it too.
 */
export const ADMIN_SYSTEM_SCOPES: readonly string[] = Object.freeze(
  Array.from(
    new Set([...CORE_ADMIN_SCOPES, ...Object.values(EXTENSION_ADMIN_SCOPES).flat()]),
  ).sort(),
);

/** Registered scopes an ADMIN does not hold, each with its reason. */
export const NOT_FOR_ADMIN_SCOPES: Readonly<Record<string, string>> = {
  [app.works.metadataExtract]:
    "admins opt out of this feature: checked with ignoreSystemAdmin at R/app/works.$workId.upload.$workVersionId/loadWorkUploadDetails.server.ts (1) and workVersionPreviews.server.ts (4), and in an extension's works routes (5)",
  [app.works.webArticleGeneration]:
    "admins opt out of this feature: checked with ignoreSystemAdmin at R/app/works.$workId/route.tsx, R/app/works.$workId/actionHelpers.server.ts, R/app/works.$workId.upload.$workVersionId/confirmWorkVersion.server.ts, and in an extension's works confirm step (1)",
  [job.read]:
    'role-unholdable: the invoker holds it on its own job (jobOwnerGrants), as does the job token; the jobs API admin branch asks system:jobs:read / system:jobs:manage',
  [job.update]:
    'role-unholdable: the invoker holds it on its own job (jobOwnerGrants), as does the job token; the jobs API admin branch asks system:jobs:read / system:jobs:manage',
};

/** Scope prefixes no ADMIN holds: the worker-only `machine:` scopes, carried only by tokens. */
export const NOT_FOR_ADMIN_PREFIXES: readonly string[] = TOKEN_ONLY_PREFIXES;
