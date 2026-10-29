import { uuidv7 as uuid } from 'uuidv7';
import type { SiteRole } from '@curvenote/scms-db';
import { formatDate } from '@curvenote/common';
import { getPrismaClient } from '../../../prisma.server.js';

export async function dbAddSiteUserRole(siteId: string, userId: string, role: SiteRole) {
  const prisma = await getPrismaClient();
  const timestamp = formatDate();
  return prisma.siteUser.create({
    data: {
      id: uuid(),
      date_created: timestamp,
      date_modified: timestamp,
      site_id: siteId,
      user_id: userId,
      role,
    },
  });
}

export async function dbRemoveSiteUserRole(
  siteId: string,
  userId: string,
  role: SiteRole,
): Promise<{ count: number }> {
  const prisma = await getPrismaClient();
  return prisma.siteUser.deleteMany({
    where: {
      site_id: siteId,
      user_id: userId,
      role,
    },
  });
}

export async function dbGetUserWithSiteRoles(userId: string) {
  const prisma = await getPrismaClient();
  return prisma.user.findFirst({
    where: { id: userId },
    include: { site_roles: true },
  });
}
