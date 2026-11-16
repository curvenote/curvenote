import { getPrismaClient } from '@curvenote/scms-server';
import type { Domain } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';

export type { Domain };

export async function dbGetDomains(siteId: string): Promise<Domain[]> {
  const prisma = await getPrismaClient();
  return prisma.domain.findMany({ where: { site_id: siteId } });
}

/** Adds a domain to the site, unsetting the site's current default first when this one is the default. */
export async function dbCreateDomain(
  siteId: string,
  hostname: string,
  is_default: boolean,
): Promise<void> {
  const prisma = await getPrismaClient();
  await prisma.$transaction(async (tx) => {
    // If this is going to be the default domain, unset any existing default
    if (is_default) {
      await tx.domain.updateMany({
        where: {
          site_id: siteId,
          default: true,
        },
        data: {
          default: false,
        },
      });
    }

    const timestamp = new Date().toISOString();
    await tx.domain.create({
      data: {
        id: uuidv7(),
        hostname,
        site: { connect: { id: siteId } },
        default: is_default,
        date_created: timestamp,
        date_modified: timestamp,
      },
      select: { id: true },
    });
  });
}

/** Deletes one of the site's domains. Returns false when the site has no domain with that id. */
export async function dbDeleteDomain(siteId: string, domainId: string): Promise<boolean> {
  const prisma = await getPrismaClient();

  const domain = await prisma.domain.findFirst({
    where: { id: domainId, site_id: siteId },
  });
  if (!domain) return false;

  if (domain.default) {
    throw new Error('Cannot delete default domain');
  }

  await prisma.domain.delete({
    where: { id: domain.id },
    select: { id: true },
  });
  return true;
}

/** Makes one of the site's domains its default. Returns false when the site has no domain with that id. */
export async function dbSetDefaultDomain(siteId: string, domainId: string): Promise<boolean> {
  const prisma = await getPrismaClient();

  return prisma.$transaction(async (tx) => {
    // Get the domain we're setting as default
    const domain = await tx.domain.findFirst({
      where: { id: domainId, site_id: siteId },
    });

    if (!domain) return false;

    // Unset any existing default domain for this site
    await tx.domain.updateMany({
      where: {
        site_id: domain.site_id,
        default: true,
      },
      data: {
        default: false,
      },
    });

    // Set the new default domain
    await tx.domain.update({
      where: { id: domain.id },
      data: { default: true, date_modified: new Date().toISOString() },
      select: { id: true },
    });
    return true;
  });
}
