const BASE = 'https://scms.invalid';

/**
 * A `returnTo` value we're willing to redirect to after sign-in: a path on our own site, or null.
 *
 * Without this, a crafted `/auth/...?returnTo=https://elsewhere` link sends someone off-site
 * once they've signed in. Protocol-relative (`//host`) and backslash (`/\host`) forms are
 * refused too, since browsers treat both as another origin.
 */
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/')) return null;
  if (value.startsWith('//') || value.startsWith('/\\')) return null;
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE) return null;
    const path = url.pathname + url.search + url.hash;
    // Normalizing can make one: `/a/..//elsewhere` comes out as `//elsewhere`.
    if (path.startsWith('//') || path.startsWith('/\\')) return null;
    return path;
  } catch {
    return null;
  }
}
