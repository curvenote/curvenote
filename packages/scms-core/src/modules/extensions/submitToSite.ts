import type { ServerExtension } from './types.js';

/**
 * Resolves the extension that owns submit-to-site for a site.
 * Requires both `getOperatedSites` (site match) and a declared `submitToSite` handler.
 * Extensions that operate a site but omit `submitToSite` use the central route instead.
 */
export function resolveSubmitToSiteExtension(
  extensions: ServerExtension[],
  siteName: string,
): ServerExtension | undefined {
  return extensions.find(
    (extension) => !!extension.submitToSite && !!extension.getOperatedSites?.()?.includes(siteName),
  );
}

export type SiteSubmitScopeExtension = Pick<
  ServerExtension,
  'getOperatedSites' | 'getSiteSubmitScope'
>;

/**
 * The scope a user needs to submit to an external site: the one its operating extension names
 * through `getSiteSubmitScope`. Undefined when no extension operates the site or none of its
 * operators names a scope, in which case nobody can submit to it.
 */
export function resolveSiteSubmitScope(
  extensions: SiteSubmitScopeExtension[],
  siteName: string,
): string | undefined {
  return extensions
    .filter((extension) => extension.getOperatedSites?.()?.includes(siteName))
    .map((extension) => extension.getSiteSubmitScope?.(siteName))
    .find((scope): scope is string => !!scope);
}
