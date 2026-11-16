import { getLowLevelPrismaClient } from '@curvenote/scms-db';
import { createUserToken } from '@curvenote/scms-server';

/** The seeded user whose API token the CLI tests sign. */
const STEVE_ID = '17WdmI3lFHfXjIiWY56FSbxYRkS2';

/** Signs the seeded user's API token, as `curvenote token set` would receive it. */
export async function signSteveToken(api: AppConfig['api']): Promise<string> {
  const prisma = await getLowLevelPrismaClient();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: STEVE_ID } });
  const token = await prisma.userToken.findFirstOrThrow({ where: { user_id: STEVE_ID } });
  await prisma.$disconnect();
  return createUserToken(
    user,
    token.id,
    api.userTokenAudience,
    api.userTokenIssuer,
    token.description,
    api.tokenConfigUrl,
    api.jwtSigningSecret,
  );
}
