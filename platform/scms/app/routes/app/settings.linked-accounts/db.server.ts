import { dbAddConfirmedEmailAddress, getPrismaClient } from '@curvenote/scms-server';

export async function dbGetLinkedAccountsByUserId(userId: string) {
  const prisma = await getPrismaClient();
  return prisma.userLinkedAccount.findMany({
    where: {
      user_id: userId,
    },
    orderBy: {
      date_linked: 'asc',
    },
  });
}

export async function dbDeleteLinkedAccount(userId: string, provider: string) {
  const prisma = await getPrismaClient();
  return prisma.userLinkedAccount.delete({
    where: {
      uniqueProviderUserId: {
        user_id: userId,
        provider,
      },
    },
  });
}

/** Makes one of the user's linked accounts their primary sign-in. */
export async function dbSetPrimaryProvider(userId: string, provider: string) {
  const prisma = await getPrismaClient();
  return prisma.user.update({
    where: { id: userId },
    data: { primaryProvider: provider, date_modified: new Date().toISOString() },
  });
}

/**
 * Turns on email sign-in for a confirmed address: it's added to the account as a confirmed
 * address (any confirmed address signs in), and becomes primary only if there's none yet.
 */
export function dbSetEmailSignIn(userId: string, email: string) {
  return dbAddConfirmedEmailAddress(userId, email);
}
