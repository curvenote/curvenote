import type { SiteRole } from '@curvenote/scms-db';
import { getPrismaClient, MACHINE_SYSTEM_ROLES } from '@curvenote/scms-server';

/** Each person's roles on the site, for the people in `userIds`. */
export async function dbGetSiteRolesOf(siteId: string, userIds: string[]) {
  const prisma = await getPrismaClient();
  const rows = await prisma.siteUser.findMany({
    where: { site_id: siteId, user_id: { in: userIds } },
    select: { user_id: true, role: true },
  });
  const roles = new Map<string, SiteRole[]>();
  for (const row of rows) roles.set(row.user_id, [...(roles.get(row.user_id) ?? []), row.role]);
  return roles;
}

/** How many people, other than those in `userIds`, are the site's Admins. Machines don't count. */
export async function dbCountOtherSiteAdmins(siteId: string, userIds: string[]) {
  const prisma = await getPrismaClient();
  const admins = await prisma.siteUser.findMany({
    where: {
      site_id: siteId,
      role: 'ADMIN',
      user_id: { notIn: userIds },
      user: { system_role: { notIn: [...MACHINE_SYSTEM_ROLES] } },
    },
    select: { user_id: true },
    distinct: ['user_id'],
  });
  return admins.length;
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
    /** When they were first given a role on the site. */
    joined: user.site_roles.map((sr) => sr.date_created).sort()[0] ?? user.date_created,
  }));
}
