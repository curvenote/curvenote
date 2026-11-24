import { uuidv7 } from 'uuidv7';
import type { SiteRole } from '@curvenote/scms-db';
import { getLowLevelPrismaClient, SystemRole } from '@curvenote/scms-db';
import { createUserToken } from '@curvenote/scms-server';

/** The seeded user whose API token the CLI tests sign. */
const STEVE_ID = '17WdmI3lFHfXjIiWY56FSbxYRkS2';

/** Signs the seeded user's API token, as `curvenote token set` would receive it. */
export async function signSteveToken(api: AppConfig['api']): Promise<string> {
  const token = await signUserToken(api, STEVE_ID);
  await (await getLowLevelPrismaClient()).$disconnect();
  return token;
}

/** Signs an API token for the user, creating the token's row if the user has none. */
export async function signUserToken(api: AppConfig['api'], userId: string): Promise<string> {
  const prisma = await getLowLevelPrismaClient();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const now = new Date().toISOString();
  const token =
    (await prisma.userToken.findFirst({ where: { user_id: userId } })) ??
    (await prisma.userToken.create({
      data: {
        id: uuidv7(),
        user_id: userId,
        description: 'CLI smoke test',
        date_created: now,
        date_modified: now,
      },
    }));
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

/** Creates a user with an optional role on one site, and returns its id. */
export async function createUser(
  name: string,
  siteRole?: { siteName: string; role: SiteRole },
): Promise<string> {
  const prisma = await getLowLevelPrismaClient();
  const now = new Date().toISOString();
  const id = `cli-smoke-${name}-${uuidv7()}`;
  await prisma.user.create({
    data: {
      id,
      email: `${id}@example.com`,
      display_name: `CLI smoke ${name}`,
      system_role: SystemRole.USER,
      date_created: now,
      date_modified: now,
    },
  });
  if (siteRole) {
    const site = await prisma.site.findUniqueOrThrow({ where: { name: siteRole.siteName } });
    await prisma.siteUser.create({
      data: {
        id: uuidv7(),
        user_id: id,
        site_id: site.id,
        role: siteRole.role,
        date_created: now,
        date_modified: now,
      },
    });
  }
  return id;
}
