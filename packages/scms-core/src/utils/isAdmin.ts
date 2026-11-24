import { SystemRole } from '@curvenote/scms-db';

/**
 * Check if the current user has admin privileges
 *
 * @deprecated A role is not a permission: ask a scope with `clientHasScope`, or
 * `app:analytics:exclude` for analytics.
 */
export function isAdmin(user?: { system_role: SystemRole | string } | null): boolean {
  if (!user) return false;
  return user.system_role === SystemRole.ADMIN;
}
