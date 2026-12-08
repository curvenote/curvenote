export const SITES_ROUTER_LIST_INTENT = 'sites-router-list';
export const SITES_ROUTER_CREATE_INTENT = 'sites-router-create';
export const SITES_ROUTER_UPDATE_INTENT = 'sites-router-update';
export const SITES_ROUTER_DELETE_INTENT = 'sites-router-delete';

export type SitesRouterDomainCheck =
  | { attached: false }
  | {
      attached: true;
      isDefault: boolean;
      site: { id: string; name: string; title: string; private: boolean };
    };

export type SitesRouterRow = { slug: string; domain: string; check: SitesRouterDomainCheck };

type ErrorResult = { error: { type: 'general'; message: string } };

export type SitesRouterListResult = { success: true; routes: SitesRouterRow[] } | ErrorResult;

export type SitesRouterSaveResult =
  { success: true; route?: SitesRouterRow; deleted?: string } | ErrorResult;

/** A warning about where a route lands, or null when it reaches a public site. */
export function domainCheckWarning(check: SitesRouterDomainCheck): string | null {
  if (!check.attached) return 'No site on this workspace has this domain yet';
  if (check.site.private) return 'Visitors will be asked to sign in';
  return null;
}
