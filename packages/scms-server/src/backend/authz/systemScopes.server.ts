/**
 * A user's system and custom role scopes, read exactly as the scope helpers read them today
 * (moved here from `scopes.helpers.server.ts` so `principalForUser` and the helpers share them).
 *
 * Both return canonical scope names: a legacy name in `SCOPE_ALIASES` is replaced by
 * its `ext:` name, once.
 */
import {
  canonicalScopes,
  isAnonUnholdableScope,
  isRoleUnholdableScope,
} from '@curvenote/scms-core/server';
import { SystemRole } from '@curvenote/scms-db';
import type { UserDBO } from '../db.types.js';
import {
  getDefaultSystemRoleScopes,
  isSystemScope,
  systemRoleMayHoldSystemScopes,
} from '../roles.server.js';
import type { PrincipalUser } from './types.js';

/**
 * Drop `system:*` scopes from a system role that may not hold them, so a `SystemRoleScope` row
 * edited to give e.g. USER `system:admin` grants nothing, the scopes no role holds
 * (`machine:*`, `job:read`, `job:update`) from every system role, and `site:` and `work:`
 * scopes from the ANON role: a raw one is an all grant, which an anonymous caller never gets.
 */
export function allowedSystemRoleScopes(
  role: UserDBO['system_role'] | null | undefined,
  scopes: string[],
): string[] {
  const mayHoldSystem = systemRoleMayHoldSystemScopes(role);
  const anon = role === SystemRole.ANON;
  return scopes.filter(
    (scope) =>
      !isRoleUnholdableScope(scope) &&
      (mayHoldSystem || !isSystemScope(scope)) &&
      !(anon && isAnonUnholdableScope(scope)),
  );
}

/** Defined in scms-core, so the System Roles editor reads the same rule. */
export { isAnonUnholdableScope };

/**
 * The user's system scopes as the helpers read them today (SystemRoleScope row, else code default;
 * filters), with canonical names.
 */
export function effectiveSystemScopes(
  user: Pick<PrincipalUser, 'system_role' | 'system_scopes'>,
): string[] {
  const loadedScopes = user.system_scopes;
  if (Array.isArray(loadedScopes) && loadedScopes.every((scope) => typeof scope === 'string')) {
    return canonicalScopes(allowedSystemRoleScopes(user.system_role, loadedScopes));
  }
  return canonicalScopes(getDefaultSystemRoleScopes(user.system_role));
}

/**
 * Scopes from user.roles (UserRole/Role assignments), with canonical names. Only a role whose
 * scopes are an array of strings counts. Custom roles never grant `system:*` scopes, nor
 * the scopes no role holds (`machine:*`, `job:read`, `job:update`), so any stored on a role are
 * dropped.
 */
export function customRoleScopes(user: Pick<PrincipalUser, 'roles'>): string[] {
  const held = (user.roles || []).reduce((acc, r) => {
    const scopes = r.role.scopes;
    if (Array.isArray(scopes) && scopes.every((s) => typeof s === 'string')) {
      return [
        ...acc,
        ...(scopes as string[]).filter((s) => !isSystemScope(s) && !isRoleUnholdableScope(s)),
      ];
    }
    return acc;
  }, [] as string[]);
  return canonicalScopes(held);
}
