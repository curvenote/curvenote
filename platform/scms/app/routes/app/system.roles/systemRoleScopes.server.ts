import type { Prisma, SystemRole } from '@curvenote/scms-db';
import type { SystemRoleScopeConfig as SystemRoleScopeConfigBase } from '@curvenote/scms-server';
import {
  getPrismaClient,
  getDefaultSystemRoleScopes,
  isSystemRole,
  isValidScopeFormat,
  processScopes,
  SYSTEM_ROLES,
} from '@curvenote/scms-server';
import { uuidv7 } from 'uuidv7';

export type SystemRoleScopeConfig = SystemRoleScopeConfigBase & {
  fallback_scopes: string[];
};

export async function getAllSystemRoleScopes(): Promise<SystemRoleScopeConfig[]> {
  const prisma = await getPrismaClient();
  const rows = await prisma.systemRoleScope.findMany({
    select: {
      role: true,
      scopes: true,
      date_created: true,
      date_modified: true,
    },
  });

  const rowByRole = new Map<SystemRole, (typeof rows)[number]>();
  for (const row of rows) {
    if (isSystemRole(row.role)) {
      rowByRole.set(row.role, row);
    }
  }

  return SYSTEM_ROLES.map((role) => {
    const row = rowByRole.get(role);
    return {
      role,
      scopes: row ? processScopes(row.scopes) : getDefaultSystemRoleScopes(role),
      fallback_scopes: getDefaultSystemRoleScopes(role),
      date_created: row?.date_created ?? null,
      date_modified: row?.date_modified ?? null,
    };
  });
}

/** The role's row changed after the editor loaded it: saving would drop that change. */
export class SystemRoleChangedError extends Error {
  constructor(role: string) {
    super(
      `${role} was changed by someone else after you opened this page. Reload to see their change, then make yours again`,
    );
    this.name = 'SystemRoleChangedError';
  }
}

/**
 * The row's `date_modified` when the editor loaded it, so a save made from an old copy is refused:
 * null when the role had no row, undefined to skip the check.
 */
export type ExpectedModified = string | null | undefined;

/**
 * The role's row before a change, locked (SELECT … FOR UPDATE) for the rest of the transaction,
 * so two saves at once each log the row the other left; null when there is no row.
 * Throws SystemRoleChangedError when the row is not the one the editor loaded, so the second of two
 * saves from the same page load can't silently drop the first.
 */
async function lockedScopesBefore(
  tx: Prisma.TransactionClient,
  role: SystemRole,
  expectedModified: ExpectedModified,
): Promise<string[] | null> {
  const rows = await tx.$queryRaw<{ scopes: unknown; date_modified?: string | null }[]>`
    SELECT scopes, date_modified FROM "SystemRoleScope" WHERE role = ${role}::"SystemRole" FOR UPDATE`;
  const row = rows[0];
  if (expectedModified !== undefined && (row?.date_modified ?? null) !== expectedModified) {
    throw new SystemRoleChangedError(role);
  }
  return row ? processScopes(row.scopes) : null;
}

export async function updateSystemRoleScopes(
  role: string,
  scopes: string[],
  updatedBy: string,
  expectedModified?: ExpectedModified,
): Promise<SystemRoleScopeConfig> {
  if (!isSystemRole(role)) throw new Error(`Invalid system role: ${role}`);
  const systemRole: SystemRole = role;
  if (scopes.length === 0) throw new Error('At least one scope is required');

  const invalidScopes = scopes.filter((scope) => !isValidScopeFormat(scope));
  if (invalidScopes.length > 0) {
    throw new Error(
      `Invalid scope format: ${invalidScopes.join(', ')}. Scopes must be lowercase and colon-delimited.`,
    );
  }

  const now = new Date().toISOString();
  const prisma = await getPrismaClient();
  await prisma.$transaction(async (tx) => {
    // the row before the change: null when the role read its code default
    const before = await lockedScopesBefore(tx, systemRole, expectedModified);
    await tx.systemRoleScope.upsert({
      where: { role: systemRole },
      create: {
        role: systemRole,
        date_created: now,
        date_modified: now,
        scopes,
      },
      update: {
        date_modified: now,
        scopes,
      },
      select: { role: true },
    });

    await tx.activity.create({
      data: {
        id: uuidv7(),
        date_created: now,
        date_modified: now,
        activity_by_id: updatedBy,
        activity_type: 'ROLE_UPDATED',
        data: {
          role: systemRole,
          scopes,
          system_role: true,
          before,
          ...(before === null ? { default: true } : {}),
          after: scopes,
        },
      },
      select: { id: true },
    });
  });

  const allRoles = await getAllSystemRoleScopes();
  const updated = allRoles.find((row) => row.role === systemRole);
  if (!updated) {
    throw new Error(`Failed to recover updated row for system role: ${role}`);
  }
  return updated;
}

export async function deleteSystemRoleScopes(
  role: string,
  deletedBy: string,
  expectedModified?: ExpectedModified,
): Promise<SystemRoleScopeConfig> {
  if (!isSystemRole(role)) throw new Error(`Invalid system role: ${role}`);
  const systemRole: SystemRole = role;

  const now = new Date().toISOString();
  const prisma = await getPrismaClient();
  await prisma.$transaction(async (tx) => {
    // the row the reset removes: null when there was none
    const before = await lockedScopesBefore(tx, systemRole, expectedModified);
    await tx.systemRoleScope.deleteMany({
      where: { role: systemRole },
    });

    await tx.activity.create({
      data: {
        id: uuidv7(),
        date_created: now,
        date_modified: now,
        activity_by_id: deletedBy,
        activity_type: 'ROLE_UPDATED',
        data: {
          role: systemRole,
          system_role: true,
          deleted: true,
          before,
          ...(before === null ? { default: true } : {}),
          // no row: the role reads its code default
          after: null,
        },
      },
      select: { id: true },
    });
  });

  return {
    role: systemRole,
    scopes: getDefaultSystemRoleScopes(systemRole),
    fallback_scopes: getDefaultSystemRoleScopes(systemRole),
    date_created: null,
    date_modified: null,
  };
}
