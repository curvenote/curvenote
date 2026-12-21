import {
  assertMayDisableInTransaction,
  assertNotLastActiveAdmin,
  getPrismaClient,
} from '@curvenote/scms-server';
import { KnownResendEvents, welcomeEmailSubject } from '@curvenote/scms-core/server';
import { ActivityType } from '@curvenote/scms-db';
import { uuidv7 as uuid } from 'uuidv7';
import type {
  DisableTarget,
  SecureContext,
  withAppPlatformAdminContext,
} from '@curvenote/scms-server';

export type UserDTO = Awaited<ReturnType<typeof dbGetUsers>>[0];

export async function dbGetUsers() {
  const prisma = await getPrismaClient();
  return prisma.user.findMany({
    select: {
      id: true,
      date_created: true,
      date_modified: true,
      email: true,
      username: true,
      display_name: true,
      system_role: true,
      primaryProvider: true,
      pending: true,
      ready_for_approval: true,
      disabled: true,
      site_roles: {
        include: {
          site: true,
        },
      },
      linkedAccounts: {
        select: {
          id: true,
          provider: true,
          date_linked: true,
          pending: true,
          profile: true,
        },
      },
      roles: {
        include: {
          role: {
            select: {
              id: true,
              name: true,
              title: true,
              description: true,
              scopes: true,
            },
          },
        },
      },
    },
    orderBy: {
      display_name: 'asc',
    },
  });
}

export async function dbGetUserByIdForAnalytics(userId: string) {
  try {
    const prisma = await getPrismaClient();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        display_name: true,
        system_role: true,
        primaryProvider: true,
        pending: true,
        ready_for_approval: true,
        disabled: true,
        roles: {
          include: {
            role: {
              select: {
                name: true,
                scopes: true,
              },
            },
          },
        },
      },
    });
    return user;
  } catch (error) {
    console.error('dbGetUserByIdForAnalytics failed:', { userId, error });
    return null;
  }
}

/**
 * Best-effort analytics after a platform user mutation. Must not throw: the DB action
 * has already succeeded; failures here should not surface as 500 or prompt retries.
 */
export async function runPlatformUserAnalytics(
  ctx: Awaited<ReturnType<typeof withAppPlatformAdminContext>>,
  userId: string,
  run: () => Promise<void>,
) {
  try {
    const updatedUser = await dbGetUserByIdForAnalytics(userId);
    if (updatedUser) {
      await ctx.identifyEvent(updatedUser);
    }
    await run();
  } catch (error) {
    console.error('Platform user analytics failed:', { userId, error });
  }
}

export async function dbCountUsers() {
  const prisma = await getPrismaClient();
  return prisma.user.count({
    where: {
      system_role: 'USER',
    },
  });
}

export async function dbUpdateUserNullFields(
  id: string,
  data: { username: string; display_name: string },
) {
  const prisma = await getPrismaClient();

  const user = await prisma.user.findUnique({
    where: { id },
    select: { username: true, display_name: true }, // Fetch only relevant fields
  });

  if (user) {
    return prisma.user.update({
      where: { id },
      data: {
        username: user.username === null ? data.username : undefined,
        display_name: user.display_name === null ? data.display_name : undefined,
        date_modified: new Date().toISOString(),
      },
    });
  }

  throw new Error('User not found');
}

/**
 * Disables or enables a user, with a USER_DISABLED / USER_ENABLED Activity row. Disabling runs the
 * last-admin check first, in the same transaction: the active admin rows are
 * locked, and the last active admin cannot be disabled (LastAdminError). Then the user's row is
 * locked and read, and `mayDisable` (the route's mayDisableUser) decides on it there:
 * DisableNotAllowedError when it refuses, before any write.
 */
export async function dbToggleUserDisabled(
  id: string,
  disabled: boolean,
  activityByUserId: string,
  mayDisable?: (target: DisableTarget) => boolean,
) {
  const prisma = await getPrismaClient();
  const dateCreated = new Date().toISOString();

  return prisma.$transaction(async (tx) => {
    if (disabled) {
      await assertNotLastActiveAdmin(tx, id);
      await assertMayDisableInTransaction(tx, id, mayDisable);
    }
    const user = await tx.user.update({
      where: { id },
      data: {
        disabled,
        date_modified: dateCreated,
      },
    });

    await tx.activity.create({
      data: {
        id: uuid(),
        date_created: dateCreated,
        date_modified: dateCreated,
        activity_by_id: activityByUserId,
        activity_type: disabled ? ActivityType.USER_DISABLED : ActivityType.USER_ENABLED,
        user_id: id,
        status: disabled ? 'DISABLED' : 'ENABLED',
      },
      select: { id: true },
    });

    return user;
  });
}

export async function dbApproveUser(userId: string, activityByUserId: string) {
  const prisma = await getPrismaClient();
  const dateCreated = new Date().toISOString();

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId, ready_for_approval: true },
      data: {
        pending: false,
        ready_for_approval: false,
        date_modified: dateCreated,
      },
    });

    await tx.activity.create({
      data: {
        id: uuid(),
        date_created: dateCreated,
        date_modified: dateCreated,
        activity_by_id: activityByUserId,
        activity_type: ActivityType.USER_APPROVED,
        user_id: userId,
        status: 'APPROVED',
      },
      select: { id: true },
    });

    return user;
  });
}

/**
 * Rejects a user waiting for approval: disabled and pending, with a USER_REJECTED Activity row.
 * Rejecting disables the user, so the same guards as disabling run first, in the same
 * transaction: the last-admin check (LastAdminError) and `mayDisable` on the locked row
 * (DisableNotAllowedError).
 */
export async function dbRejectUser(
  userId: string,
  activityByUserId: string,
  mayDisable?: (target: DisableTarget) => boolean,
) {
  const prisma = await getPrismaClient();
  const dateCreated = new Date().toISOString();

  return prisma.$transaction(async (tx) => {
    await assertNotLastActiveAdmin(tx, userId);
    await assertMayDisableInTransaction(tx, userId, mayDisable);
    const user = await tx.user.update({
      where: { id: userId, ready_for_approval: true },
      data: {
        pending: true,
        ready_for_approval: true,
        disabled: true,
        date_modified: dateCreated,
      },
    });

    await tx.activity.create({
      data: {
        id: uuid(),
        date_created: dateCreated,
        date_modified: dateCreated,
        activity_by_id: activityByUserId,
        activity_type: ActivityType.USER_REJECTED,
        user_id: userId,
        status: 'REJECTED',
      },
      select: { id: true },
    });

    return user;
  });
}

export async function approveAndNotifyUser(ctx: SecureContext, userId: string) {
  await dbApproveUser(userId, ctx.user!.id);
  const prisma = await getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  if (user?.email) {
    await ctx.sendEmail({
      eventType: KnownResendEvents.USER_WELCOME,
      to: user.email,
      subject: welcomeEmailSubject(ctx.$config.app?.branding, true),
      templateProps: {
        approval: true,
      },
    });
  }
}
