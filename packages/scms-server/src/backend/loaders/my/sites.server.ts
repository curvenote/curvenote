import type { UserSitesDTO } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import { getPrismaClient } from '../../prisma.server.js';
import type { Context } from '../../context.server.js';
import { hasSiteScope } from '../../roles.server.js';
import { userHasGlobalScope } from '../../scopes.helpers.server.js';
import { error401, scopes } from '@curvenote/scms-core/server';
import { formatSiteDTO, siteComputeHubsInclude } from '../sites/get.server.js';
import type { MyUserDBO } from '../../db.types.js';

/**
 * List the sites for the user.
 *
 * For users with site:list on every site (`userHasGlobalScope`; in bypass mode the
 * holder of the system admin scope), this will be all the sites. For other users, this will be all
 * the sites they have site:list on through a site role.
 *
 * @param user
 * @returns
 * @see listWorksForUser
 */
async function dbListSitesForUser(user: MyUserDBO) {
  if (userHasGlobalScope(user, [scopes.site.list], 'site')) {
    // lookup across all sites
    const prisma = await getPrismaClient();
    const sites = await prisma.site.findMany({
      // where: {
      //   external: false,
      // },
      include: {
        site_users: true,
        submissionKinds: true,
        collections: { orderBy: { date_created: 'desc' } },
        domains: true,
        tags: { orderBy: { label: 'asc' } },
        ...siteComputeHubsInclude,
      },
      orderBy: { name: 'asc' },
    });

    return sites.map((site) => {
      const { site_users, ...rest } = site;
      const user_roles = site_users.filter((su) => su.user_id === user.id).map((su) => su.role);
      return {
        ...rest,
        role: user_roles[0] ?? null,
      };
    });
  } else {
    // lookup only for sites the user has a role for
    const prisma = await getPrismaClient();
    const site_users = await prisma.siteUser.findMany({
      where: {
        user: {
          id: user.id,
        },
        site: {
          external: false,
        },
      },
      include: {
        site: {
          include: {
            submissionKinds: true,
            collections: { orderBy: { date_created: 'desc' } },
            domains: true,
            tags: { orderBy: { label: 'asc' } },
            ...siteComputeHubsInclude,
          },
        },
      },
      distinct: ['site_id'],
    });

    const sitesWithRole = site_users.map((su) => {
      const { site, role } = su;
      return {
        ...site,
        role,
      };
    });

    // Sort by name (case-insensitive)
    sitesWithRole.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    return sitesWithRole.filter(({ role }) => hasSiteScope(role, scopes.site.list));
  }
}

export type UserSiteDBO = Awaited<ReturnType<typeof dbListSitesForUser>>[0];

function formatMySitesDTO(ctx: Context, sites: UserSiteDBO[]): UserSitesDTO {
  return {
    items: sites.map((site) => ({ ...formatSiteDTO(ctx, site), role: site.role })),
    links: {
      self: ctx.asApiUrl('/my/sites'),
      user: ctx.asApiUrl('/my/user'),
    },
  };
}

export default async function (ctx: Context) {
  if (!ctx.user) throw error401();
  const dbo = await dbListSitesForUser(ctx.user);
  return formatMySitesDTO(ctx, dbo);
}
