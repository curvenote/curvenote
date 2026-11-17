import { getPrismaClient } from '@curvenote/scms-server';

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
