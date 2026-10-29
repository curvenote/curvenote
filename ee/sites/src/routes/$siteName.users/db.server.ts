import { getPrismaClient, MACHINE_SYSTEM_ROLES } from '@curvenote/scms-server';

export async function dbGetUserByEmail(email: string) {
  const prisma = await getPrismaClient();
  return prisma.user.findFirst({
    where: { email },
    include: {
      site_roles: {
        include: {
          site: {
            select: {
              id: true,
            },
          },
        },
      },
    },
  });
}

export async function dbGetSiteUsers(siteName: string) {
  const prisma = await getPrismaClient();
  return prisma.user.findMany({
    where: {
      system_role: { notIn: [...MACHINE_SYSTEM_ROLES] },
      site_roles: {
        some: {
          site: {
            name: siteName,
          },
        },
      },
    },
    include: {
      site_roles: {
        where: {
          site: {
            name: siteName,
          },
        },
      },
    },
  });
}

export type DBO = Exclude<Awaited<ReturnType<typeof dbGetSiteUsers>>, null | undefined>;

export function dtoSiteUsers(dbo: DBO) {
  return dbo.map((user) => ({
    id: user.id,
    display_name: user.display_name,
    date_created: user.date_created,
    email: user.email,
    role: user.system_role,
    site_roles: user.site_roles.map((sr) => sr.role),
  }));
}
