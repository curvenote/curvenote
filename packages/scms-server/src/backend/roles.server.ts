import { SiteRole, SystemRole, WorkRole } from '@curvenote/scms-db';
import { app, job, system, site, work } from '@curvenote/scms-core/server';
import { getPrismaClient } from './prisma.server.js';
import { ADMIN_SYSTEM_SCOPES } from './adminScopes.js';

export const SCOPE_FORMAT_REGEX = /^[a-z]+(?::[a-z0-9-]+)+$/;

export function isValidScopeFormat(scope: string): boolean {
  return SCOPE_FORMAT_REGEX.test(scope);
}

const SYSTEM_ROLE_SET = new Set<string>(Object.values(SystemRole));

export function isSystemRole(value: string): value is SystemRole {
  return SYSTEM_ROLE_SET.has(value);
}

/**
 * `system:*` scopes grant system admin. Only these system roles may hold them: never another
 * system role, and never a custom role.
 */
const SYSTEM_SCOPE_ROLES = new Set<SystemRole>([SystemRole.ADMIN, SystemRole.SYSTEM_SERVICE]);

export function isSystemScope(scope: string): boolean {
  return scope.startsWith('system:');
}

export function systemRoleMayHoldSystemScopes(role: SystemRole | null | undefined): boolean {
  return role != null && SYSTEM_SCOPE_ROLES.has(role);
}

/** Runtime order follows the Prisma `SystemRole` enum definition. */
export const SYSTEM_ROLES: readonly SystemRole[] = Object.freeze(
  Object.values(SystemRole) as SystemRole[],
);

/** Machine users excluded from people search and similar human-facing listings. */
export const MACHINE_SYSTEM_ROLES: readonly SystemRole[] = [
  SystemRole.SERVICE,
  SystemRole.SYSTEM_SERVICE,
];

export const DEFAULT_SYSTEM_ROLE_SCOPES: Record<SystemRole, string[]> = {
  [SystemRole.SYSTEM_SERVICE]: [system.admin],
  // The explicit ADMIN list (role-scope migration 20261114200000_admin_explicit_scopes), with
  // system:admin for the bypass
  [SystemRole.ADMIN]: [...ADMIN_SYSTEM_SCOPES],
  [SystemRole.SERVICE]: [
    work.list,
    work.create,
    // Role-scope migration 20261114170000_api_route_scopes
    app.works.createDraft,
    app.uploads.create,
    app.routers.create,
    job.create.cliCheck,
    // Role-scope migration 20261114171000_app_route_scopes
    app.users.search,
    app.help.request,
  ],
  [SystemRole.USER]: [
    work.list,
    // Role-scope migration 20261114170000_api_route_scopes
    work.create,
    app.uploads.create,
    app.routers.create,
    job.create.cliCheck,
    // Role-scope migration 20261114171000_app_route_scopes
    app.users.search,
    app.help.request,
    app.works.feature,
    app.sites.feature,
    app.sites.request,
    app.dashboard.feature,
    app.settings.feature,
    app.settings.linkedAccounts.read,
    app.settings.linkedAccounts.manage,
    app.settings.tokens.read,
    app.settings.tokens.manage,
    app.settings.emails.read,
    app.settings.emails.update,
    app.settings.account.read,
    app.settings.account.update,
  ],
  [SystemRole.ANON]: [],
};

export function processScopes(scopes: unknown): string[] {
  if (!Array.isArray(scopes)) return [];
  return scopes.filter((scope): scope is string => typeof scope === 'string');
}

export interface SystemRoleScopeConfig {
  role: SystemRole;
  scopes: string[];
  date_created: string | null;
  date_modified: string | null;
}

export async function getSystemRoleScopeConfig(role: SystemRole): Promise<SystemRoleScopeConfig> {
  const prisma = await getPrismaClient();
  const row = await prisma.systemRoleScope.findUnique({
    where: { role },
    select: {
      role: true,
      scopes: true,
      date_created: true,
      date_modified: true,
    },
  });
  if (!row) {
    return {
      role,
      scopes: getDefaultSystemRoleScopes(role),
      date_created: null,
      date_modified: null,
    };
  }
  return {
    role,
    scopes: processScopes(row.scopes),
    date_created: row.date_created,
    date_modified: row.date_modified,
  };
}

export function getDefaultSystemRoleScopes(role: SystemRole | null | undefined): string[] {
  if (role == null) return [];
  const scopes = DEFAULT_SYSTEM_ROLE_SCOPES[role];
  if (!Array.isArray(scopes)) return [];
  return [...scopes];
}

const SITE_ROLES: Record<SiteRole, Set<string>> = {
  [SiteRole.ADMIN]: new Set([
    site.list,
    site.read,
    site.update,
    site.details,
    site.analytics.read,
    site.analytics.list,
    site.domains.list,
    site.domains.create,
    site.domains.delete,
    site.domains.update,
    site.submissions.list,
    site.submissions.read,
    site.submissions.create,
    site.submissions.update,
    site.submissions.versions.create,
    site.submissions.delete,
    site.publishing,
    site.kinds.list,
    site.kinds.read,
    site.kinds.create,
    site.kinds.update,
    site.kinds.delete,
    site.tags.list,
    site.tags.read,
    site.tags.create,
    site.tags.update,
    site.tags.delete,
    site.doi.read,
    site.doi.register,
    site.doi.configure,
    site.compute.read,
    site.compute.update,
    site.collections.list,
    site.collections.read,
    site.collections.create,
    site.collections.update,
    site.collections.delete,
    site.users.list,
    site.users.read,
    site.users.update,
    site.users.delete,
    site.users.admin,
    site.serviceAccount.list,
    site.serviceAccount.read,
    site.serviceAccount.create,
    site.serviceAccount.delete,
    site.serviceAccount.tokens.create,
    site.serviceAccount.tokens.delete,
  ]),
  [SiteRole.SUBMITTER]: new Set([site.submissions.create, site.submissions.versions.create]),
  [SiteRole.MEMBER]: new Set([
    site.list,
    site.read,
    site.details,
    site.kinds.list,
    site.kinds.read,
    site.collections.list,
    site.collections.read,
    site.submissions.list,
    site.submissions.read,
    site.submissions.create,
    site.submissions.versions.create,
    site.doi.read,
  ]),
  [SiteRole.PUBLIC]: new Set([site.read]),
  [SiteRole.UNRESTRICTED]: new Set([
    site.read,
    site.kinds.list,
    site.kinds.read,
    site.collections.list,
    site.collections.read,
    site.submissions.create,
  ]),
};

const WORK_ROLES: Record<WorkRole, Set<string>> = {
  [WorkRole.OWNER]: new Set([
    work.id.read,
    work.id.update,
    work.id.archive,
    work.id.submissions.list,
    work.id.submissions.read,
    work.id.submissions.create,
    work.id.submissions.update,
    work.id.submissions.versions.create,
    work.id.submissions.delete,
    work.id.submissions.submit,
    work.id.users.read,
    work.id.users.update,
    work.id.checks.read,
    work.id.checks.dispatch,
  ]),
  [WorkRole.CONTRIBUTOR]: new Set([
    work.id.read,
    work.id.update,
    work.id.submissions.list,
    work.id.submissions.read,
    work.id.submissions.create,
    work.id.submissions.update,
    work.id.submissions.versions.create,
    work.id.users.read,
    work.id.checks.read,
    work.id.checks.dispatch,
  ]),
  [WorkRole.VIEWER]: new Set([work.id.read, work.id.users.read, work.id.checks.read]),
};

export function hasDefaultScopeViaSystemRole(
  role: SystemRole | null | undefined,
  scope: string,
): boolean {
  return getDefaultSystemRoleScopes(role).includes(scope);
}

export function hasSiteScope(role: SiteRole, scope: string): boolean {
  const s = scope;
  const has = SITE_ROLES[role]?.has(s) ?? false;
  return has;
}

export function hasWorkScope(role: WorkRole, scope: string): boolean {
  const s = scope;
  const has = WORK_ROLES[role]?.has(s) ?? false;
  return has;
}

export function getSystemRoleScopes(role: SystemRole): string[] {
  return getDefaultSystemRoleScopes(role);
}

export function getSiteRoleScopes(role: SiteRole): string[] {
  return Array.from(SITE_ROLES[role]);
}

export function getWorkRoleScopes(role: WorkRole): string[] {
  return Array.from(WORK_ROLES[role]);
}
