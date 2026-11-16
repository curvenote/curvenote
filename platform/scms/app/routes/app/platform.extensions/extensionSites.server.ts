import { data } from 'react-router';
import type { ServerExtension } from '@curvenote/scms-core';
import { getEnabledExtensionConfigs } from '@curvenote/scms-core/server';
import { getPrismaClient, sites, type SecureContext } from '@curvenote/scms-server';

function titleOf(item: { name: string; content: unknown }): string {
  return (item.content as { title?: string } | null)?.title ?? item.name;
}

function enabledExtensionsWithSeeds(ctx: SecureContext, extensions: ServerExtension[]) {
  const enabledIds = Object.keys(getEnabledExtensionConfigs(ctx.$config));
  return extensions.filter(
    (ext) => enabledIds.includes(ext.id) && (ext.getSiteSeeds?.().length ?? 0) > 0,
  );
}

async function loadSiteStatus(seed: { name: string; title: string }) {
  const prisma = await getPrismaClient();
  const site = await prisma.site.findUnique({
    where: { name: seed.name },
    select: {
      title: true,
      private: true,
      restricted: true,
      default_workflow: true,
      submissionKinds: { select: { name: true, content: true } },
      collections: { select: { name: true, content: true } },
      _count: { select: { submissions: true } },
    },
  });
  if (!site) return { name: seed.name, title: seed.title, installed: false as const };

  const submitted = await prisma.submission.count({
    where: { site: { name: seed.name }, is_listed: true },
  });
  return {
    name: seed.name,
    title: site.title,
    installed: true as const,
    private: site.private,
    restricted: site.restricted,
    defaultWorkflow: site.default_workflow,
    kinds: site.submissionKinds.map(titleOf),
    collections: site.collections.map(titleOf),
    submissions: site._count.submissions,
    submitted,
  };
}

export type ExtensionSiteStatus = Awaited<ReturnType<typeof loadSiteStatus>>;

/** The status of each site the enabled extensions can install, keyed by extension id. */
export async function loadExtensionSites(ctx: SecureContext, extensions: ServerExtension[]) {
  const entries = await Promise.all(
    enabledExtensionsWithSeeds(ctx, extensions).map(
      async (ext) =>
        [ext.id, await Promise.all((ext.getSiteSeeds?.() ?? []).map(loadSiteStatus))] as const,
    ),
  );
  return Object.fromEntries(entries) as Record<string, ExtensionSiteStatus[]>;
}

/** Create a site from the seed of an enabled extension. */
export async function installExtensionSite(
  ctx: SecureContext,
  extensions: ServerExtension[],
  siteName: string,
) {
  const seed = enabledExtensionsWithSeeds(ctx, extensions)
    .flatMap((ext) => ext.getSiteSeeds?.() ?? [])
    .find((candidate) => candidate.name === siteName);
  if (!seed) {
    return data(
      { error: { type: 'general', message: `No enabled extension provides "${siteName}"` } },
      { status: 400 },
    );
  }

  // dbCreateSite writes to what it is given, and a seed is usually a shared constant
  const { kinds, collections, ...siteConfig } = structuredClone(seed);
  const result = await sites.dbCreateSite(ctx, {
    kinds,
    collections,
    siteConfig: siteConfig as sites.CreateSiteData['siteConfig'],
  });
  if ('data' in result) {
    const message = Object.values(result.data.error).join('; ');
    return data({ error: { type: 'general', message } }, { status: 400 });
  }
  return { success: true };
}
