/**
 * The audit and the guards for system-role changes.
 *
 * - Every change of a user's system role writes ROLE_ASSIGNED { user_id, data: { system_role: true,
 *   from, to } }, in the transaction that makes the change.
 * - Nobody can demote or disable the last active admin (system role ADMIN, not disabled, not
 *   pending, not waiting for approval: withAppContext locks out a user with ready_for_approval). The check locks the active admin rows (SELECT … FOR UPDATE, in id order) in the
 *   transaction that writes, so two changes at once cannot both pass: the second waits for the
 *   first, then sees the rows as the first left them.
 * - The ADMIN SystemRoleScope row must keep the scopes needed to open the System area and repair
 *   the row, the Roles and Users screens' read scopes among them. Deleting the row is allowed:
 *   ADMIN then reads its code default, the explicit list, which holds them.
 * - Only a holder of system:users:manage may disable an ADMIN or SYSTEM_SERVICE user or the
 *   submissions service account. The check is userHasScope, so unless api.authzEnforce
 *   is `scopes`, a system admin passes it through the system:admin bypass.
 */
import { SystemRole } from '@curvenote/scms-db';
import type { Prisma } from '@curvenote/scms-db';
import { system } from '@curvenote/scms-core/server';
import { uuidv7 } from 'uuidv7';
import type { UserWithRolesDBO } from '../db.types.js';
import { userHasScope } from '../scopes.helpers.server.js';

/**
 * Scopes the ADMIN row must keep, or nobody can open the System area or repair the row: the
 * manage scopes and the read scopes of the Roles and Users screens they are used on.
 */
export const ADMIN_LOCKOUT_SCOPES: readonly string[] = Object.freeze([
  system.admin,
  system.systemRoles.manage,
  system.users.manage,
  system.roles.read,
  system.users.read,
]);

/** Removing this user's ADMIN role, or enabling them, would leave no active admin. */
export class LastAdminError extends Error {
  constructor(message = 'This is the last active admin: make another user an admin first') {
    super(message);
    this.name = 'LastAdminError';
  }
}

/**
 * The actor may not disable (or reject) this user: mayDisableUser refused, decided inside the
 * transaction that would write, on the user's row as locked there.
 */
export class DisableNotAllowedError extends Error {
  constructor(message = 'Disabling an admin or the service account needs system:users:manage') {
    super(message);
    this.name = 'DisableNotAllowedError';
  }
}

/** The user row a may-disable guard decides on: read inside the transaction, locked. */
export type DisableTarget = { id: string; system_role: SystemRole };

/**
 * Inside a transaction: locks and reads the user's id and system role (SELECT … FOR UPDATE), and
 * throws DisableNotAllowedError when `mayDisable` refuses it. Call it after
 * assertNotLastActiveAdmin, so every writer takes the locks in the same order.
 */
export async function assertMayDisableInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  mayDisable: ((target: DisableTarget) => boolean) | undefined,
): Promise<void> {
  if (!mayDisable) return;
  const rows = await tx.$queryRaw<DisableTarget[]>`
    SELECT id, system_role FROM "User" WHERE id = ${userId} FOR UPDATE`;
  const target = rows[0];
  if (target && !mayDisable({ id: target.id, system_role: target.system_role })) {
    throw new DisableNotAllowedError();
  }
}

/** An ADMIN row update would drop scopes in ADMIN_LOCKOUT_SCOPES. */
export class AdminRowLockoutError extends Error {
  readonly missing: string[];
  constructor(missing: string[]) {
    super(
      `The ADMIN role must keep ${missing.join(', ')}, or nobody could manage users and system roles`,
    );
    this.name = 'AdminRowLockoutError';
    this.missing = missing;
  }
}

/**
 * Inside a transaction: locks the active ADMIN users (system_role ADMIN, not disabled, not pending,
 * not waiting for approval) with SELECT … FOR UPDATE, in id order, and throws LastAdminError when
 * `userId` is one of them and the only one. Call it before reading or writing the user, so every writer takes the locks in the
 * same order.
 */
export async function assertNotLastActiveAdmin(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  const active = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "User"
    WHERE system_role = ${SystemRole.ADMIN}::"SystemRole" AND disabled = false AND pending = false
      AND ready_for_approval = false
    ORDER BY id
    FOR UPDATE`;
  const ids = active.map((row) => row.id);
  if (ids.includes(userId) && ids.length === 1) throw new LastAdminError();
}

/** Throws AdminRowLockoutError (naming them) when an ADMIN row would drop any ADMIN_LOCKOUT_SCOPES. */
export function assertAdminRowKeepsAccess(scopes: readonly string[]): void {
  const missing = ADMIN_LOCKOUT_SCOPES.filter((scope) => !scopes.includes(scope));
  if (missing.length > 0) throw new AdminRowLockoutError(missing);
}

/**
 * False when the target is an ADMIN or SYSTEM_SERVICE user, or is the submissions service account
 * (`api.submissionsServiceAccount.id`), and the actor lacks system:users:manage (userHasScope, with
 * the system:admin bypass in bypass mode). Enabling a user is not restricted.
 */
export function mayDisableUser(
  actor: UserWithRolesDBO | null | undefined,
  target: { id: string; system_role: SystemRole | string | null },
  config: { api?: { submissionsServiceAccount?: { id?: string } } },
): boolean {
  const serviceAccountId = config.api?.submissionsServiceAccount?.id;
  const guarded =
    target.system_role === SystemRole.ADMIN ||
    target.system_role === SystemRole.SYSTEM_SERVICE ||
    (!!serviceAccountId && target.id === serviceAccountId);
  if (!guarded) return true;
  return userHasScope(actor, system.users.manage);
}

/** Writes ROLE_ASSIGNED { user_id, data: { system_role: true, from, to } }. */
export async function recordSystemRoleChange(
  tx: Prisma.TransactionClient,
  actorId: string,
  userId: string,
  from: SystemRole,
  to: SystemRole,
): Promise<void> {
  const now = new Date().toISOString();
  await tx.activity.create({
    data: {
      id: uuidv7(),
      date_created: now,
      date_modified: now,
      activity_by_id: actorId,
      activity_type: 'ROLE_ASSIGNED',
      user_id: userId,
      data: { system_role: true, from, to },
    },
    select: { id: true },
  });
}

/**
 * Inside a transaction: changes a user's system role. A demotion of an admin is checked first
 * (assertNotLastActiveAdmin, which locks the active admin rows), then the user is read, updated
 * and the change recorded. A change to the role the user already has writes nothing.
 */
export async function changeUserSystemRole(
  tx: Prisma.TransactionClient,
  actorId: string,
  userId: string,
  to: SystemRole,
): Promise<{ changed: boolean; from: SystemRole; to: SystemRole }> {
  if (to !== SystemRole.ADMIN) await assertNotLastActiveAdmin(tx, userId);
  const current = await tx.user.findUnique({
    where: { id: userId },
    select: { system_role: true },
  });
  if (!current) throw new Error('User not found');
  const from = current.system_role;
  if (from === to) return { changed: false, from, to };
  await tx.user.update({
    where: { id: userId },
    data: { system_role: to, date_modified: new Date().toISOString() },
    select: { id: true },
  });
  await recordSystemRoleChange(tx, actorId, userId, from, to);
  return { changed: true, from, to };
}
