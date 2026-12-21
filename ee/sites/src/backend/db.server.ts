import { getPrismaClient } from '@curvenote/scms-server';

/**
 * Site data structure for internal app use
 * This includes fields not exposed via the public API
 */
export type SiteAppData = {
  magicLinksEnabled?: boolean;
  /** Enterprise: site admins may register DOIs under the site's own Crossref prefix. */
  doiCustomPrefixEnabled?: boolean;
  /** Whether Compute has been added to the site, so its admins get Site > Compute. Set by a system admin. */
  computeEnabled?: boolean;
  /** Site admins may register Journal Articles under Curvenote's prefix. */
  // Add other app-specific site data fields here as needed
};

/**
 * Extended site information for use within the app
 * Includes internal data not exposed via public API
 */
export type SiteWithAppData = {
  id: string;
  name: string;
  title: string;
  description: string | null;
  private: boolean;
  restricted: boolean;
  data: SiteAppData | null;
};

/**
 * Get site with app-specific data for internal use
 * This should NOT be used for public API responses
 */
export async function getSiteWithAppData(siteName: string): Promise<SiteWithAppData | null> {
  const prisma = await getPrismaClient();
  const site = await prisma.site.findUnique({
    where: { name: siteName },
    select: {
      id: true,
      name: true,
      title: true,
      description: true,
      private: true,
      restricted: true,
      data: true,
    },
  });

  if (!site) return null;

  return {
    ...site,
    data: (site.data as SiteAppData) ?? null,
  };
}
