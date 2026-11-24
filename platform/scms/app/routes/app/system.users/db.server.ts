import { changeUserSystemRole, getPrismaClient } from '@curvenote/scms-server';
import { SystemRole } from '@curvenote/scms-db';

export type SystemUserDTO = Awaited<ReturnType<typeof dbGetSystemUsers>>[0];

export async function dbGetSystemUsers() {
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
    },
    orderBy: {
      display_name: 'asc',
    },
  });
}

export async function dbCountSystemUsers() {
  const prisma = await getPrismaClient();
  return prisma.user.count();
}

/**
 * Changes a user's system role in one transaction: the active admin rows are
 * locked and the last active admin cannot be demoted (LastAdminError), then the row is updated and
 * ROLE_ASSIGNED { user_id, data: { system_role: true, from, to } } is written, authored by `actorId`.
 */
export async function dbUpdateUserSystemRole(actorId: string, userId: string, systemRole: string) {
  // Validate the system role
  const validRoles = Object.values(SystemRole) as string[];
  if (!validRoles.includes(systemRole)) {
    throw new Error('Invalid system role');
  }

  const prisma = await getPrismaClient();
  return prisma.$transaction(async (tx) => {
    await changeUserSystemRole(tx, actorId, userId, systemRole as SystemRole);
    return tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        date_created: true,
        date_modified: true,
        email: true,
        username: true,
        display_name: true,
        system_role: true,
      },
    });
  });
}
