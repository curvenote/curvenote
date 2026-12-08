import { formatDate } from '@curvenote/common';
import { getPrismaClient } from '@curvenote/scms-server';
import type { SitesRouterDomainCheck } from '../../admin/sitesRouterAdmin.js';
import {
  SITES_ROUTER_TYPE,
  sitesRouterDataSchema,
  sitesRouterObjectId,
  slugSchema,
  type SitesRouterRoute,
} from './validate.js';

/** A failure to show to the admin as is (duplicate slug, missing route, invalid input). */
export class SitesRouterError extends Error {}

/**
 * Another request can win between our read and our write: two creates or renames to one slug
 * (P2002, unique violation), or an edit of a route someone just changed or deleted (P2025, no row
 * matched the `where`). Both become a message for the admin; anything else is rethrown.
 */
function raceError(e: any, slugs: { taken?: string; gone?: string }): unknown {
  if (e?.code === 'P2002' && slugs.taken) {
    return new SitesRouterError(`A route for /sites/${slugs.taken} already exists`);
  }
  if (e?.code === 'P2025' && slugs.gone) {
    return new SitesRouterError(`The route for /sites/${slugs.gone} no longer exists`);
  }
  return e;
}

function parseRow(row: { data: unknown }): SitesRouterRoute | null {
  const parsed = sitesRouterDataSchema.safeParse(row.data);
  return parsed.success ? parsed.data : null;
}

function parseInput(slug: string, domain: string): SitesRouterRoute {
  const parsed = sitesRouterDataSchema.safeParse({ slug, domain });
  if (!parsed.success) {
    throw new SitesRouterError(parsed.error.issues.map((issue) => issue.message).join('; '));
  }
  return parsed.data;
}

function parseSlug(slug: string): string {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) throw new SitesRouterError(parsed.error.issues[0].message);
  return parsed.data;
}

/** Every route, ordered by slug (the id is the slug behind a fixed prefix). Rows whose data no longer validates are left out. */
export async function listSitesRoutes(): Promise<SitesRouterRoute[]> {
  const prisma = await getPrismaClient();
  const rows = await prisma.object.findMany({
    where: { type: SITES_ROUTER_TYPE },
    orderBy: { id: 'asc' },
  });
  return rows.map(parseRow).filter((route): route is SitesRouterRoute => route !== null);
}

/** The route for a slug (lowercased), or null when there is none or its data is invalid. */
export async function getSitesRoute(slug: string): Promise<SitesRouterRoute | null> {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) return null;
  const prisma = await getPrismaClient();
  const row = await prisma.object.findUnique({
    where: { id: sitesRouterObjectId(parsed.data), type: SITES_ROUTER_TYPE },
  });
  return row ? parseRow(row) : null;
}

export async function createSitesRoute(
  slug: string,
  domain: string,
  userId: string | null,
): Promise<SitesRouterRoute> {
  const route = parseInput(slug, domain);
  const prisma = await getPrismaClient();
  const id = sitesRouterObjectId(route.slug);
  const existing = await prisma.object.findUnique({ where: { id }, select: { id: true } });
  if (existing) throw new SitesRouterError(`A route for /sites/${route.slug} already exists`);
  const now = formatDate();
  try {
    await prisma.object.create({
      data: {
        id,
        type: SITES_ROUTER_TYPE,
        date_created: now,
        date_modified: now,
        created_by_id: userId,
        data: route,
        occ: 0,
      },
      select: { id: true },
    });
  } catch (e: any) {
    throw raceError(e, { taken: route.slug });
  }
  return route;
}

/**
 * Change a route's domain, its slug, or both. A new slug moves the route to a new row (the id
 * holds the slug), deleting the old one in the same transaction.
 */
export async function updateSitesRoute(
  currentSlug: string,
  update: { slug: string; domain: string },
): Promise<SitesRouterRoute> {
  const fromSlug = parseSlug(currentSlug);
  const route = parseInput(update.slug, update.domain);
  const prisma = await getPrismaClient();
  const fromId = sitesRouterObjectId(fromSlug);
  const current = await prisma.object.findUnique({
    where: { id: fromId, type: SITES_ROUTER_TYPE },
  });
  if (!current) throw new SitesRouterError(`No route for /sites/${fromSlug}`);
  const now = formatDate();

  if (route.slug === fromSlug) {
    try {
      await prisma.object.update({
        where: { id: fromId, type: SITES_ROUTER_TYPE },
        data: { data: route, date_modified: now, occ: { increment: 1 } },
        select: { id: true },
      });
    } catch (e: any) {
      throw raceError(e, { gone: fromSlug });
    }
    return route;
  }

  const toId = sitesRouterObjectId(route.slug);
  const taken = await prisma.object.findUnique({ where: { id: toId }, select: { id: true } });
  if (taken) throw new SitesRouterError(`A route for /sites/${route.slug} already exists`);
  try {
    await prisma.$transaction([
      prisma.object.delete({ where: { id: fromId, type: SITES_ROUTER_TYPE } }),
      prisma.object.create({
        data: {
          id: toId,
          type: SITES_ROUTER_TYPE,
          date_created: current.date_created,
          date_modified: now,
          created_by_id: current.created_by_id,
          data: route,
          occ: 0,
        },
        select: { id: true },
      }),
    ]);
  } catch (e: any) {
    throw raceError(e, { taken: route.slug, gone: fromSlug });
  }
  return route;
}

/** Delete a route; answers the (normalized) slug it deleted. */
export async function deleteSitesRoute(slug: string): Promise<string> {
  const parsed = parseSlug(slug);
  const prisma = await getPrismaClient();
  const { count } = await prisma.object.deleteMany({
    where: { id: sitesRouterObjectId(parsed), type: SITES_ROUTER_TYPE },
  });
  if (count === 0) throw new SitesRouterError(`No route for /sites/${parsed}`);
  return parsed;
}

export type DomainCheck = SitesRouterDomainCheck;

/** For each domain, the site on this workspace it is attached to, if any. One query. */
export async function checkDomains(domains: string[]): Promise<Record<string, DomainCheck>> {
  const unique = [...new Set(domains.map((d) => d.trim().toLowerCase()))];
  const result: Record<string, DomainCheck> = Object.fromEntries(
    unique.map((domain) => [domain, { attached: false }]),
  );
  if (unique.length === 0) return result;
  const prisma = await getPrismaClient();
  // Hostnames are stored as typed, so match them whatever their case.
  const rows = await prisma.domain.findMany({
    where: {
      OR: unique.map((domain) => ({ hostname: { equals: domain, mode: 'insensitive' as const } })),
    },
    include: { site: { select: { id: true, name: true, title: true, private: true } } },
  });
  for (const row of rows) {
    result[row.hostname.toLowerCase()] = { attached: true, isDefault: row.default, site: row.site };
  }
  return result;
}
