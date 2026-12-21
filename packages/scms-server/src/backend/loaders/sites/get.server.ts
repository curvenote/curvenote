import { getPrismaClient } from '../../prisma.server.js';
import { paramContainsNulByte } from '../../db-params.server.js';
import type {
  CollectionSummaryDTO,
  Host,
  Site as SiteConfig,
  SiteDTO,
  SiteThemeConfig,
  SiteWithContentDTO,
} from '@curvenote/common';
import { formatFooterLinks, formatSocialLinks } from '../../format.server.js';
import { coerceToObject, error404 } from '@curvenote/scms-core/server';
import type { Collection, SiteRole } from '@curvenote/scms-db';
import type { Context } from '../../context.server.js';
import type { UserDBO } from '../../db.types.js';
import { createSiteRootUrl } from '../../domains.server.js';
import { formatTagRefDTO, type TagRow } from './tags/format.server.js';
import {
  patchComputeHubs,
  themeConfigNamesServer,
  withoutCompute,
  type SiteComputeHubLink,
} from '../compute/patch.js';

export type SiteUserDBO = { site_id: string; user_id: string; role: SiteRole };
export type UserWithSiteRolesDBO = UserDBO & { site_roles: SiteUserDBO[] };

/**
 * The `include` that brings a site's compute hubs, which {@link formatSiteDTO} patches into its
 * theme config, and whether any hub is on the site. A query whose result feeds `formatSiteDTO`
 * for a theme or an API client must add it, or the site goes out with whatever hub its theme
 * config last held, and with compute on even when no hub is on it.
 */
export const siteComputeHubsInclude = {
  computeHubAccess: { select: { id: true }, take: 1 },
  computeHubs: {
    select: {
      kind: { select: { name: true } },
      compute_hub: {
        select: {
          kind: true,
          url: true,
          title: true,
          description: true,
          icon: true,
          client_proxy_url: true,
          git_puller_target_path: true,
        },
      },
    },
  },
} as const;

export async function dbGetSite(name: string) {
  if (paramContainsNulByte(name)) return null;
  const prisma = await getPrismaClient();
  return prisma.site.findUnique({
    where: { name },
    include: {
      submissionKinds: true,
      collections: {
        orderBy: { date_created: 'desc' },
      },
      domains: true,
      tags: {
        select: { id: true, name: true, label: true },
        orderBy: { label: 'asc' },
      },
      ...siteComputeHubsInclude,
    },
  });
}

// `tags` is typed as optional here (rather than inherited as-is from `dbGetSite`'s
// literal `include`) because `dbListMany` (see `list.server.ts`) accepts a
// caller-supplied `include` that may omit the tag catalog, and other queries
// across the codebase (e.g. `my/sites.server.ts`) build objects of this same
// `DBO` shape too. `formatSiteDTO` guards this with `dbo.tags ?? []`.
//
// Trade-off: this removes the compile-time tripwire a required field would give.
// Any new query whose result feeds `formatSiteDTO` MUST add a `tags` include
// (see `dbGetSite` above for the shape) or it will silently report an empty
// tag catalog instead of failing to compile.
//
// `computeHubs` is optional for the same reason, with the same trade-off, and its rows may lack
// the hub when a caller's `include` asks for `computeHubs: true`: see `siteComputeHubsInclude`.
export type DBO = Omit<
  NonNullable<Awaited<ReturnType<typeof dbGetSite>>>,
  'tags' | 'computeHubs' | 'computeHubAccess'
> & {
  tags?: TagRow[];
  computeHubs?: object[];
  computeHubAccess?: object[];
};

function computeHubLinks(dbo: DBO): SiteComputeHubLink[] {
  return (dbo.computeHubs ?? []).filter(
    (link): link is SiteComputeHubLink => 'compute_hub' in link && 'kind' in link,
  );
}

/**
 * The theme config the site API sends: the site's hubs patched in, and compute switched off when
 * no hub is on the site and its theme config names no server. A query that didn't include the
 * site's hubs leaves compute as its theme config has it.
 */
function siteThemeConfig(dbo: DBO, themeConfig: SiteThemeConfig | undefined) {
  if (dbo.computeHubAccess?.length === 0 && !themeConfigNamesServer(themeConfig)) {
    return withoutCompute(themeConfig);
  }
  return patchComputeHubs(themeConfig, computeHubLinks(dbo));
}

export async function dbGetSiteContent(site: DBO) {
  if (!site.content_id) return;
  const prisma = await getPrismaClient();
  const work = await prisma.work.findUnique({
    where: { id: site.content_id },
    include: {
      versions: {
        take: 1,
        orderBy: { date_created: 'desc' },
      },
    },
  });
  return work?.versions[0];
}

export type SiteContentDBO = NonNullable<Awaited<ReturnType<typeof dbGetSiteContent>>>;

export async function dbGetUserSiteRoles(userId: string, siteId: string) {
  const prisma = await getPrismaClient();
  const siteUsers = await prisma.siteUser.findMany({
    where: {
      user_id: userId,
      site_id: siteId,
    },
    include: {
      site: {
        select: {
          id: true,
          name: true,
          title: true,
        },
      },
    },
  });
  return siteUsers;
}

/** Fields read by {@link formatCollectionSummaryDTO}. */
export type CollectionSummaryInput = Pick<
  Collection,
  'id' | 'name' | 'slug' | 'workflow' | 'content' | 'open'
>;

export function formatCollectionSummaryDTO(dbo: CollectionSummaryInput): CollectionSummaryDTO {
  return {
    id: dbo.id,
    name: dbo.name,
    slug: dbo.slug,
    workflow: dbo.workflow,
    content: coerceToObject(dbo.content),
    open: dbo.open,
  };
}

export function formatSiteDTO(ctx: Context, dbo: DBO): SiteDTO {
  const site = dbo.metadata as unknown as SiteConfig;
  const siteRootUrl = createSiteRootUrl(dbo);

  return {
    id: dbo.id,
    name: dbo.name ?? '',
    default_workflow: dbo.default_workflow,
    title: dbo.title ?? '',
    private: dbo.private ?? false,
    url: siteRootUrl,
    restricted: dbo.restricted ?? false,
    external: dbo.external ?? false,
    description: dbo.description ?? '',
    favicon: site.favicon ?? undefined,
    tagline: site.tagline || undefined,
    logo: site.logo,
    logo_dark: site.logo_dark,
    footer_logo: site.footer_logo || undefined,
    footer_logo_dark: site.footer_logo_dark || undefined,
    footer_links: formatFooterLinks(site.footer_links),
    social_links: formatSocialLinks(site.social_links),
    theme_config: siteThemeConfig(dbo, site.theme_config || undefined),
    collections: dbo.collections.map((c) => formatCollectionSummaryDTO(c)),
    tags: (dbo.tags ?? []).map((t) => formatTagRefDTO(t)),
    links: {
      self: ctx.asApiUrl(`/sites/${dbo.name}`),
      html: siteRootUrl,
      collections: ctx.asApiUrl(`/sites/${dbo.name}/collections`),
      works: ctx.asApiUrl(`/sites/${dbo.name}/works`),
    },
  };
}

export function formatSiteWithContentDTO(
  ctx: Context,
  dbo: DBO,
  contentVersion?: SiteContentDBO,
): SiteWithContentDTO {
  const site = dbo.metadata as unknown as { content: Host };
  const cdn = contentVersion?.cdn ?? ctx.$config.api.knownBucketInfoMap.cdn?.cdn;
  const key = contentVersion?.cdn_key;
  const content: Host = cdn && key ? { cdn, key } : site.content || '';

  const dto = formatSiteDTO(ctx, dbo);

  return { ...dto, content };
}

export default async function (ctx: Context, siteName: string) {
  const dbo = await dbGetSite(siteName);
  if (!dbo || !dbo.metadata) throw error404();
  return formatSiteDTO(ctx, dbo);
}
