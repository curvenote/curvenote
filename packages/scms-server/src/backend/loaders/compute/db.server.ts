import { uuidv7 as uuid } from 'uuidv7';
import type { ActivityType } from '@curvenote/scms-db';
import type { ComputeHubDTO, ComputeHubKindValue } from '@curvenote/scms-core';
import { getPrismaClient } from '../../prisma.server.js';

/** What a system admin enters for a hub. */
export type ComputeHubInput = {
  kind: ComputeHubKindValue;
  url: string;
  title: string;
  description?: string | null;
  icon?: string | null;
  client_proxy_url?: string | null;
  git_puller_target_path?: string | null;
};

const hubFields = {
  id: true,
  kind: true,
  url: true,
  title: true,
  description: true,
  icon: true,
  client_proxy_url: true,
  git_puller_target_path: true,
} as const;

export function formatComputeHubDTO(hub: ComputeHubDTO): ComputeHubDTO {
  return {
    id: hub.id,
    kind: hub.kind,
    url: hub.url,
    title: hub.title,
    description: hub.description,
    icon: hub.icon,
    client_proxy_url: hub.client_proxy_url,
    git_puller_target_path: hub.git_puller_target_path,
  };
}

/** Every registered hub, with the sites it is attached to and the sites and kinds that use it. */
export async function dbListComputeHubs() {
  const prisma = await getPrismaClient();
  return prisma.computeHub.findMany({
    select: {
      ...hubFields,
      site_access: {
        select: { site: { select: { id: true, name: true, title: true } } },
        orderBy: { site: { title: 'asc' } },
      },
      sites: {
        select: {
          site_id: true,
          kind: { select: { name: true } },
        },
      },
    },
    orderBy: { title: 'asc' },
  });
}

/** Every site, for a system admin choosing which to attach a hub to. */
export async function dbListSitesForComputeHubs() {
  const prisma = await getPrismaClient();
  return prisma.site.findMany({
    select: { id: true, name: true, title: true, data: true },
    orderBy: { title: 'asc' },
  });
}

export async function dbGetComputeHub(id: string) {
  const prisma = await getPrismaClient();
  return prisma.computeHub.findUnique({ where: { id }, select: hubFields });
}

export async function dbCreateComputeHub(input: ComputeHubInput) {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  return prisma.computeHub.create({
    data: { id: uuid(), date_created: now, date_modified: now, ...input },
    select: hubFields,
  });
}

export async function dbUpdateComputeHub(id: string, input: ComputeHubInput) {
  const prisma = await getPrismaClient();
  return prisma.computeHub.update({
    where: { id },
    data: { ...input, date_modified: new Date().toISOString() },
    select: hubFields,
  });
}

/** Removes a hub attached to no site. Returns false, removing nothing, while it is attached. */
export async function dbDeleteComputeHub(id: string): Promise<boolean> {
  const prisma = await getPrismaClient();
  return prisma.$transaction(async (tx) => {
    if ((await tx.siteComputeHubAccess.count({ where: { compute_hub_id: id } })) > 0) return false;
    await tx.computeHub.delete({ where: { id } });
    return true;
  });
}

/** The hubs attached to a site, which it and its kinds can choose from. */
export async function dbListSiteComputeHubAccess(siteId: string) {
  const prisma = await getPrismaClient();
  const access = await prisma.siteComputeHubAccess.findMany({
    where: { site_id: siteId },
    select: { compute_hub: { select: hubFields } },
    orderBy: { compute_hub: { title: 'asc' } },
  });
  return access.map((a) => a.compute_hub);
}

/** Attaches a hub to a site. Throws a unique violation (P2002) when it is attached already. */
export async function dbAddSiteComputeHub(siteId: string, hubId: string) {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  await prisma.siteComputeHubAccess.create({
    data: {
      id: uuid(),
      date_created: now,
      date_modified: now,
      site_id: siteId,
      compute_hub_id: hubId,
    },
  });
}

/**
 * Detaches a hub from a site. The site, and any of its kinds, that used the hub then use none.
 * Returns how many of those uses were removed.
 */
export async function dbRemoveSiteComputeHub(siteId: string, hubId: string): Promise<number> {
  const prisma = await getPrismaClient();
  return prisma.$transaction(async (tx) => {
    const uses = await tx.siteComputeHub.deleteMany({
      where: { site_id: siteId, compute_hub_id: hubId },
    });
    await tx.siteComputeHubAccess.deleteMany({
      where: { site_id: siteId, compute_hub_id: hubId },
    });
    return uses.count;
  });
}

/** The hubs a site uses: its own (`kind` null) and its kinds'. */
export async function dbListSiteComputeHubs(siteId: string) {
  const prisma = await getPrismaClient();
  return prisma.siteComputeHub.findMany({
    where: { site_id: siteId },
    select: {
      kind_id: true,
      kind: { select: { name: true } },
      compute_hub: { select: hubFields },
    },
  });
}

/**
 * Sets the hub a site (`kindId` null) or one of its kinds uses, replacing the one it had.
 * `hubId` null means no hub.
 */
export async function dbSetSiteComputeHub(
  siteId: string,
  kindId: string | null,
  hubId: string | null,
) {
  const prisma = await getPrismaClient();
  await prisma.$transaction(async (tx) => {
    await tx.siteComputeHub.deleteMany({ where: { site_id: siteId, kind_id: kindId } });
    if (!hubId) return;
    const now = new Date().toISOString();
    await tx.siteComputeHub.create({
      data: {
        id: uuid(),
        date_created: now,
        date_modified: now,
        site_id: siteId,
        kind_id: kindId,
        compute_hub_id: hubId,
      },
    });
  });
}

/**
 * Records a change to the registry on the activity log: on the site's log when a hub is attached
 * to or detached from one, else on no site's, as hubs belong to none.
 */
export async function dbLogComputeHubActivity(
  userId: string,
  activityType: ActivityType,
  hub: Pick<ComputeHubDTO, 'id' | 'kind' | 'url'>,
  siteId?: string,
) {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  await prisma.activity.create({
    data: {
      id: uuid(),
      date_created: now,
      date_modified: now,
      activity_by_id: userId,
      activity_type: activityType,
      site_id: siteId,
      data: { hub_id: hub.id, kind: hub.kind, url: hub.url },
    },
    select: { id: true },
  });
}
