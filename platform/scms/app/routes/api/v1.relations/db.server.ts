import { getWorksListingPrismaClient, sites } from '@curvenote/scms-server';
import type { Prisma } from '@curvenote/scms-db';

const { siteWorkListingSelect } = sites.works;
type RowDBO = sites.works.RowDBO;

/** The site listing's select, plus the name of the site each row is published on. */
const publicRowSelect = {
  ...siteWorkListingSelect,
  submission: {
    select: { ...siteWorkListingSelect.submission.select, site: { select: { name: true } } },
  },
} satisfies Prisma.SubmissionVersionSelect;

/** A site listing row for a work, and the public site it is published on. */
export type PublicWorkRow = { siteName: string; row: RowDBO };

/**
 * Each work's latest published submission version on any public, non-external site, as a site
 * listing row with the site it is on. Works not published on a public site are left out, so this is
 * also what decides which works the relations API shows. A work published on more than one public
 * site resolves to the latest publication, as the site-less DOI resolver (`doi.resolve`) does.
 */
export async function dbLatestPublicRowsForWorks(
  workIds: string[],
): Promise<Map<string, PublicWorkRow>> {
  const rows = new Map<string, PublicWorkRow>();
  if (workIds.length === 0) return rows;
  const prisma = await getWorksListingPrismaClient();
  const versions = await prisma.submissionVersion.findMany({
    where: {
      status: 'PUBLISHED',
      work_version: { work_id: { in: [...new Set(workIds)] } },
      submission: { site: { private: false, external: false } },
    },
    orderBy: [{ date_created: 'desc' }],
    select: publicRowSelect,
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
