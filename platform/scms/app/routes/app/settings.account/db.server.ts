import { getPrismaClient } from '@curvenote/scms-server';

export async function dbUpdateProfile(
  userId: string,
  { displayName, username }: { displayName: string; username?: string },
) {
  const prisma = await getPrismaClient();
  return prisma.user.update({
    where: { id: userId },
    data: {
      display_name: displayName,
      ...(username !== undefined && { username }),
      date_modified: new Date().toISOString(),
    },
  });
}

/**
 * Whether someone else has this username. Usernames are compared ignoring case: new ones are
 * lowercase, but older ones, set at signup from a provider, may not be. `User.username` has no
 * unique index yet, so this is the check.
 */
export async function dbUsernameTaken(username: string, exceptUserId: string) {
  const prisma = await getPrismaClient();
  const other = await prisma.user.findFirst({
    where: { username: { equals: username, mode: 'insensitive' }, id: { not: exceptUserId } },
    select: { id: true },
  });
  return !!other;
}
