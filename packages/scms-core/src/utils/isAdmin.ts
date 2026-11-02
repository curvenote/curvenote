import { SystemRole } from '@curvenote/scms-db';

/**
 * Check if the current user has admin privileges
 */
export function isAdmin(user?: { system_role: SystemRole | string } | null): boolean {
  if (!user) return false;
  return user.system_role === SystemRole.ADMIN;
}
