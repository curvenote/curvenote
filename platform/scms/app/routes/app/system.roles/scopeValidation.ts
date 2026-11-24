import { data as dataResponse } from 'react-router';
import { canonicalScopes, isRoleUnholdableScope, type GeneralError } from '@curvenote/scms-core';
import { isValidScopeFormat } from '@curvenote/scms-server';

/**
 * The scopes typed into a role form, trimmed and with empty entries dropped. A legacy name in
 * `SCOPE_ALIASES` is stored as its canonical `ext:` name, once; the aliases make the
 * two names the same scope, so the role's access is unchanged.
 */
export function parseScopes(scopesString: string | null | undefined): string[] {
  if (!scopesString) return [];
  return canonicalScopes(
    scopesString
      .split(/[,\n]/)
      .map((scope) => scope.trim())
      .filter(Boolean),
  );
}

export function getInvalidScopes(scopes: string[]): string[] {
  return scopes.filter((scope) => !isValidScopeFormat(scope));
}

/**
 * `machine:*`, `job:read` and `job:update` are carried only by job and cron tokens and by a job's
 * own invoker: no role holds them. A 400 in the route action error shape when `scopes` lists
 * one, else null.
 */
export function workerScopesResponse(scopes: string[], roleKind: 'Custom roles' | 'System roles') {
  const workerScopes = scopes.filter(isRoleUnholdableScope);
  if (workerScopes.length === 0) return null;
  return dataResponse(
    {
      error: {
        type: 'general',
        message: `${roleKind} cannot include worker-only scopes: ${workerScopes.join(', ')}`,
      } as GeneralError,
    },
    { status: 400 },
  );
}
