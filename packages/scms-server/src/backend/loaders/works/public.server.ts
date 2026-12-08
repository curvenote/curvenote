import type { Prisma } from '@curvenote/scms-db';
import { SiteContext } from '../../context.site.server.js';
import type { Context } from '../../context.server.js';
import { getWorksListingPrismaClient } from '../../prisma.server.js';
import { dbGetSite } from '../sites/get.server.js';
import {
  formatSiteWorkDTO,
  siteWorkListingSelect,
  type ModifiedSiteWorkDTO,
  type RowDBO,
} from '../sites/works/listing.server.js';

/**
 * Works as the public sees them, across sites: the rule the relations API uses for which works
 * anyone can see, and how it formats one. A work counts only when a version of it is published on a
 * site that is public and not external, so an answer built from these is the same for every caller.
 */

/** The site listing's select, plus the name of the site each row is published on. */
function publicRowSelect() {
  return {
    ...siteWorkListingSelect,
    submission: {
      select: { ...siteWorkListingSelect.submission.select, site: { select: { name: true } } },
    },
  } satisfies Prisma.SubmissionVersionSelect;
}

/** A site listing row for a work, and the public site it is published on. */
export type PublicWorkRow = { siteName: string; row: RowDBO };

/**
 * Each work's latest published submission version on any public, non-external site, as a site
 * listing row with the site it is on. Works not published on a public site are left out. A work
 * published on more than one public site resolves to the latest publication, as the site-less DOI
 * resolver (`doi.resolve`) does.
 * @param opts.siteName Only publications on this site (still only if it is public and not external)
 */
export async function dbLatestPublicRowsForWorks(
  workIds: string[],
  opts: { siteName?: string } = {},
): Promise<Map<string, PublicWorkRow>> {
  const rows = new Map<string, PublicWorkRow>();
  if (workIds.length === 0) return rows;
  const prisma = await getWorksListingPrismaClient();
  const versions = await prisma.submissionVersion.findMany({
    where: {
      status: 'PUBLISHED',
      work_version: { work_id: { in: [...new Set(workIds)] } },
      submission: {
        site: {
          private: false,
          external: false,
          ...(opts.siteName ? { name: opts.siteName } : {}),
        },
      },
    },
    orderBy: [{ date_created: 'desc' }],
    select: publicRowSelect(),
  });
  for (const version of versions) {
    const workId = version.work_version.work_id;
    if (rows.has(workId)) continue;
    const {
      submission: { site, ...submission },
      ...rest
    } = version;
    rows.set(workId, { siteName: site.name, row: { ...rest, submission } as RowDBO });
  }
  return rows;
}

/**
 * A formatter for public rows: each as the site works listing formats it, for the site it is
 * published on, loading each site once.
 * @returns a function giving the DTO, or undefined for a row whose site is gone
 */
export async function publicWorkFormatter(ctx: Context, rows: PublicWorkRow[]) {
  const names = [...new Set(rows.map(({ siteName }) => siteName))];
  const loaded = await Promise.all(names.map((name) => dbGetSite(name)));
  const contexts = new Map<string, SiteContext>();
  names.forEach((name, index) => {
    const site = loaded[index];
    if (site) contexts.set(name, new SiteContext(ctx, site));
  });
  return ({ siteName, row }: PublicWorkRow): ModifiedSiteWorkDTO | undefined => {
    const siteCtx = contexts.get(siteName);
    return siteCtx ? formatSiteWorkDTO(siteCtx, row) : undefined;
  };
}
