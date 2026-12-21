export const version = 'v1';

export function withApiBaseUrl(req: Request) {
  const url = new URL(req.url);
  return (path: string) =>
    `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ''}/${version}${path}`;
}

export function withBaseUrl(req: Request) {
  const url = new URL(req.url);
  return (path: string) =>
    `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ''}${path}`;
}

// A reason phrase rides the HTTP status line, which some clients and proxies bound or choke
// on (Python's http.client refuses a status line past 64KB), so the phrase stays short. The
// full message always reaches the caller in the JSON body.
const STATUS_TEXT_MAX_LENGTH = 256;

export function httpError(status: number, message: string, body?: any, init?: ResponseInit) {
  // Reduce logging noise during tests - only log unexpected errors
  const isTestEnv = process.env.NODE_ENV === 'test' || process.env.APP_CONFIG_ENV === 'test';
  const isExpectedError = status >= 400 && status < 500; // 4xx errors are often expected

  if (!isTestEnv || !isExpectedError) {
    console.error(`HTTP Error ${status}: ${message}`);
    if (body) console.error(body);
  }

  // Sanitize the message to remove non-ASCII characters that can't be used in statusText,
  // and bound it so caller-supplied content can't grow the status line without limit
  const sanitizedMessage = message.replace(/[^\x20-\x7E]/g, '?').slice(0, STATUS_TEXT_MAX_LENGTH);

  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (!headers.has('X-Content-Type-Options')) headers.set('X-Content-Type-Options', 'nosniff');

  return new Response(JSON.stringify({ ...body, status, message }), {
    status,
    statusText: sanitizedMessage,
    ...init,
    headers,
  });
}

export const MESSAGE_401 = 'Not Authorized.';
export const MESSAGE_403 = 'Insufficient permissions.';
export const MESSAGE_404 = 'Not found.';

// TODO move to utils.server
export function error401(message?: string, init?: ResponseInit) {
  if (message) console.error(message);
  return httpError(401, message ?? MESSAGE_401, init);
}

export function error403(message?: string) {
  return httpError(403, message ?? MESSAGE_403);
}

export function error404(message?: string) {
  return httpError(404, message ?? MESSAGE_404);
}

export function error405(message?: string) {
  return httpError(405, message ?? 'Method not allowed.');
}

export function validateEmail(email: unknown): email is string {
  return typeof email === 'string' && email.length > 3 && email.includes('@');
}

export const DEFAULT_REDIRECT = '/';

/**
 * This should be used any time the redirect path is user-provided
 * (Like the query string on our login/signup pages). This avoids
 * open-redirect vulnerabilities.
 * @param {string} to The redirect destination
 * @param {string} defaultRedirect The redirect to use if the to is unsafe.
 */
export function safeRedirect(
  to: FormDataEntryValue | string | null | undefined,
  defaultRedirect: string = DEFAULT_REDIRECT,
) {
  if (!to || typeof to !== 'string') {
    return defaultRedirect;
  }

  if (!to.startsWith('/') || to.startsWith('//')) {
    return defaultRedirect;
  }

  return to;
}

export function looksLikeUUID(maybeUuid: string) {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(maybeUuid);
}

export function isSafeSlug(slug: string) {
  return /^[a-zA-Z0-9-_.]+$/.test(slug);
}

/**
 * True when a URL's raw path contains a `.` or `..` segment, including
 * percent-encoded forms (`%2e`, `%2e%2e`, `.%2e`, `%2e.`).
 *
 * URL parsing normalizes dot segments away before routing, so the router never
 * sees them: `/v1/doi/%2e%2e/%2e%2e` collapses to `/` and a request addressed
 * to the `/v1` API is routed to a document route instead. Rejecting these paths
 * up front keeps a request inside the namespace it was addressed to.
 *
 * Backslashes are treated as separators too: for `http:`/`https:` URLs the
 * WHATWG parser replaces `\` with `/`, so `/v1\..\..` collapses to `/` the
 * same way `/v1/../..` does.
 */
export function pathHasDotSegments(url: string) {
  const withoutQuery = url.split(/[?#]/, 1)[0].replace(/\\/g, '/');
  const schemeEnd = withoutQuery.indexOf('://');
  const pathStart = schemeEnd === -1 ? 0 : withoutQuery.indexOf('/', schemeEnd + 3);
  const path = pathStart === -1 ? '/' : withoutQuery.slice(pathStart);
  return path.split('/').some((segment) => {
    const decoded = segment.replace(/%2e/gi, '.');
    return decoded === '.' || decoded === '..';
  });
}

/**
 * Ensures a URL ends with a trailing slash
 */
export function ensureTrailingSlash(url: string) {
  return url.endsWith('/') ? url : `${url}/`;
}

export class ErrorWithObject extends Error {
  constructor(
    message: string,
    public data?: any,
  ) {
    super(message);
    this.name = 'ErrorWithObject';
  }
}
