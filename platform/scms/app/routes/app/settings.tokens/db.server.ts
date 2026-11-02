import { uuidv7 as uuid } from 'uuidv7';
import { getPrismaClient, assertUserDefined } from '@curvenote/scms-server';
import type { Context } from '@curvenote/scms-core';
import type { Token } from './tokens';

export async function dbListUserTokens(userId: string) {
  const prisma = await getPrismaClient();
  return prisma.userToken.findMany({
    where: {
      user_id: userId,
    },
    orderBy: {
      date_created: 'desc',
    },
  });
}

export async function dbDeleteUserTokens(ctx: Context, tokenIds: string[]) {
  assertUserDefined(ctx);
  const userId = ctx.user!.id;
  const prisma = await getPrismaClient();
  return prisma.userToken.deleteMany({
    where: {
      id: { in: tokenIds },
      user_id: userId,
    },
  });
}

export async function dbCreateUserToken(
  userId: string,
  description: string,
  date_expires?: string,
) {
  const prisma = await getPrismaClient();
  const timestamp = new Date().toISOString();
  return prisma.userToken.create({
    data: {
      user_id: userId,
      id: uuid(),
      description,
      date_created: timestamp,
      date_modified: timestamp,
      date_expires,
    },
  });
}

export type DBO = Exclude<Awaited<ReturnType<typeof dbCreateUserToken>>, null | undefined>;

export function dtoUserToken(dbo: DBO): Token {
  return {
    id: dbo.id,
    description: dbo.description,
    date_created: dbo.date_created,
    date_expires: dbo.date_expires,
    last_used: dbo.date_last_used,
  };
}
