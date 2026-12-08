/**
 * The https URL on `domain` for the path after `/sites/<slug>/` and the query string, or null when
 * the path would leave that host. `rest` is the raw (still percent-encoded) path, so an encoded
 * `%2F` or `%3F` stays part of a segment rather than becoming a separator.
 */
export function sitesRouterTarget(domain: string, rest: string, search: string): string | null {
  // Browsers read `\` as `/`; drop leading slashes and resolve as a relative path, so neither a
  // `//host` nor a `scheme:` prefix can be read as a new origin. `..` stops at the root.
  const path = rest.replace(/\\/g, '/').replace(/^\/+/, '');
  let url: URL;
  try {
    url = new URL(`./${path}`, `https://${domain}/`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.host !== domain) return null;
  url.search = search;
  url.hash = '';
  return url.toString();
}
