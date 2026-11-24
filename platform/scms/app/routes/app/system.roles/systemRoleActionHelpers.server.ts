import { data as dataResponse } from 'react-router';
import type { SecureContext } from '@curvenote/scms-server';
import {
  AdminRowLockoutError,
  assertAdminRowKeepsAccess,
  invalidateAnonScopes,
  isAnonUnholdableScope,
  isSystemRole,
  isSystemScope,
  systemRoleMayHoldSystemScopes,
} from '@curvenote/scms-server';
import { SystemRole } from '@curvenote/scms-db';
import { getInvalidScopes, parseScopes, workerScopesResponse } from './scopeValidation';
import {
  SystemRoleChangedError,
  deleteSystemRoleScopes,
  updateSystemRoleScopes,
  type ExpectedModified,
} from './systemRoleScopes.server';

/**
 * `expected_modified`: the row's `date_modified` when the editor loaded it, empty when the role had
 * no row. Left out, the save is not checked (a post from before the field existed).
 */
function expectedModifiedOf(formData: FormData): ExpectedModified {
  const value = formData.get('expected_modified');
  if (typeof value !== 'string') return undefined;
  return value === '' ? null : value;
}

/** 409 in the route action error shape: the row changed after the editor loaded it. */
function staleRoleResponse(error: SystemRoleChangedError) {
  return dataResponse({ error: { type: 'general', message: error.message } }, { status: 409 });
}

export async function handleUpdateSystemRoleScopes(ctx: SecureContext, formData: FormData) {
  const role = formData.get('role');
  const scopesString = formData.get('scopes');

  if (typeof role !== 'string' || role.length === 0) {
    return dataResponse(
      {
        error: {
          type: 'validation',
          message: 'System role is required',
        },
      },
      { status: 400 },
    );
  }

  const scopes = parseScopes(typeof scopesString === 'string' ? scopesString : undefined);
  if (scopes.length === 0) {
    return dataResponse(
      {
        error: {
          type: 'validation',
          message: 'At least one scope is required',
        },
      },
      { status: 400 },
    );
  }

  const invalidScopes = getInvalidScopes(scopes);
  if (invalidScopes.length > 0) {
    return dataResponse(
      {
        error: {
          type: 'validation',
          message: `Invalid scope format: ${invalidScopes.join(', ')}. Scopes must be lowercase letters, numbers, hyphens, and colon-delimited segments (e.g., app:settings:account:read or ext:plugin:action)`,
        },
      },
      { status: 400 },
    );
  }

  // Only ADMIN and SYSTEM_SERVICE may hold system:* scopes
  const systemScopes = scopes.filter(isSystemScope);
  if (systemScopes.length > 0 && !(isSystemRole(role) && systemRoleMayHoldSystemScopes(role))) {
    return dataResponse(
      {
        error: {
          type: 'validation',
          message: `Only the ADMIN and SYSTEM_SERVICE roles can include system scopes: ${systemScopes.join(', ')}`,
        },
      },
      { status: 400 },
    );
  }

  const workerScopesError = workerScopesResponse(scopes, 'System roles');
  if (workerScopesError) return workerScopesError;

  // An anonymous caller never holds a site or work scope (a raw one is an all grant)
  const anonScopes = role === SystemRole.ANON ? scopes.filter(isAnonUnholdableScope) : [];
  if (anonScopes.length > 0) {
    return dataResponse(
      {
        error: {
          type: 'general',
          message: `The ANON role cannot include site or work scopes: ${anonScopes.join(', ')}`,
        },
      },
      { status: 400 },
    );
  }

  // The ADMIN row keeps the scopes to open the System area and repair it
  if (role === SystemRole.ADMIN) {
    try {
      assertAdminRowKeepsAccess(scopes);
    } catch (error) {
      if (!(error instanceof AdminRowLockoutError)) throw error;
      return dataResponse({ error: { type: 'general', message: error.message } }, { status: 400 });
    }
  }

  try {
    const systemRole = await updateSystemRoleScopes(
      role,
      scopes,
      ctx.user.id,
      expectedModifiedOf(formData),
    );
    // This process reads the new ANON row on its next request
    if (role === SystemRole.ANON) invalidateAnonScopes();
    return { success: true, systemRole };
  } catch (error) {
    if (error instanceof SystemRoleChangedError) return staleRoleResponse(error);
    return dataResponse(
      {
        error: {
          type: 'general',
          message: error instanceof Error ? error.message : 'Failed to update system role scopes',
        },
      },
      { status: 500 },
    );
  }
}

export async function handleDeleteSystemRoleScopes(ctx: SecureContext, formData: FormData) {
  const role = formData.get('role');
  if (typeof role !== 'string' || role.length === 0) {
    return dataResponse(
      {
        error: {
          type: 'validation',
          message: 'System role is required',
        },
      },
      { status: 400 },
    );
  }

  try {
    const systemRole = await deleteSystemRoleScopes(
      role,
      ctx.user.id,
      expectedModifiedOf(formData),
    );
    // This process reads the ANON role's code default on its next request
    if (role === SystemRole.ANON) invalidateAnonScopes();
    return { success: true, systemRole };
  } catch (error) {
    if (error instanceof SystemRoleChangedError) return staleRoleResponse(error);
    return dataResponse(
      {
        error: {
          type: 'general',
          message: error instanceof Error ? error.message : 'Failed to delete system role scopes',
        },
      },
      { status: 500 },
    );
  }
}
