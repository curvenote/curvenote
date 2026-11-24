/**
 * Principals for users, anonymous requests and job owners.
 *
 * A user's grants come from the same inputs the scope helpers read: system scopes and custom role
 * scopes as `all` grants, site roles on their site id, work roles on their work id. No cache: user
 * objects are mutated after the `Context` setter runs (`addPublicSiteRoles`), so a principal is
 * built per call.
 */
import { job as jobScopes } from '@curvenote/scms-core/server';
import { getSiteRoleScopes, getWorkRoleScopes } from '../roles.server.js';
import { customRoleScopes, effectiveSystemScopes } from './systemScopes.server.js';
import type { AnonymousPrincipal, Grant, PrincipalUser, UserPrincipal } from './types.js';

const ALL = { kind: 'all' } as const;

/** A role's scopes, or none for a role the tables do not know (the helpers answer false for it). */
function roleScopes(read: () => string[]): string[] {
  try {
    return read();
  } catch {
    return [];
  }
}

export function principalForUser(user: PrincipalUser, extra: Grant[] = []): UserPrincipal {
  const grants: Grant[] = [];
  for (const scope of effectiveSystemScopes(user)) {
    grants.push({ scope, resource: ALL, via: 'system_role' });
  }
  for (const scope of customRoleScopes(user)) {
    grants.push({ scope, resource: ALL, via: 'custom_role' });
  }
  for (const row of user.site_roles ?? []) {
    for (const scope of roleScopes(() => getSiteRoleScopes(row.role))) {
      grants.push({ scope, resource: { kind: 'site', id: row.site_id }, via: 'site_role' });
    }
  }
  for (const row of user.work_roles ?? []) {
    for (const scope of roleScopes(() => getWorkRoleScopes(row.role))) {
      grants.push({ scope, resource: { kind: 'work', id: row.work_id }, via: 'work_role' });
    }
  }
  grants.push(...extra);
  return { kind: 'user', userId: user.id, grants };
}

/** ANON role scopes as `all` grants. Default `[]` (the code default for ANON). */
export function anonymousPrincipal(
  anonScopes: string[] = [],
  extra: Grant[] = [],
): AnonymousPrincipal {
  return {
    kind: 'anonymous',
    grants: [
      ...anonScopes.map((scope): Grant => ({ scope, resource: ALL, via: 'anon_role' })),
      ...extra,
    ],
  };
}

/** `job:read` and `job:update` on the job, when `job.invoked_by_id === userId`; else []. */
export function jobOwnerGrants(
  job: { id: string; invoked_by_id: string | null },
  userId: string,
): Grant[] {
  if (!job.invoked_by_id || !userId || job.invoked_by_id !== userId) return [];
  return [jobScopes.read, jobScopes.update].map((scope): Grant => ({
    scope,
    resource: { kind: 'job', id: job.id },
    via: 'job_owner',
  }));
}
