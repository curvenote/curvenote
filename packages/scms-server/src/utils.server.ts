import {
  DEFAULT_REDIRECT,
  error405,
  getExtensionConfig,
  httpError,
  MESSAGE_401,
  MESSAGE_403,
  MESSAGE_404,
} from '@curvenote/scms-core/server';
import type { Config } from '@/types/app-config.js';
import type { ClientDeploymentConfig, Context, SimpleNavItemType } from '@curvenote/scms-core';
import { redirect } from 'react-router';
import { userHasScopes } from './backend/scopes.helpers.server.js';
import { DEFAULT_PAYLOAD_LIMITS, payloadLimits } from './backend/limits/config.js';
import { readBytes } from './backend/limits/payload.server.js';

/**
 * Throws a redirect or an error based on the provided options.
 *
 * @param code - The error code to raise
 * @param opts - The options for the function.
 * @param opts.redirect - If true, a redirect will be thrown.
 * @param opts.redirectTo - The URL to redirect to if `redirect` is true. Defaults to `DEFAULT_REDIRECT`.
 * @param opts.headers - Additional headers to include in the response.
 *
 * @throws Will throw a redirect if `opts.redirect` is true, otherwise will throw a 401 error.
 */
export function throwRedirectOrError(
  code: number,
  message: string,
  opts: {
    redirect?: boolean;
    redirectTo?: string;
    headers?: Record<string, string>;
  },
) {
  if (opts.redirect ?? opts.redirectTo)
    throw redirect(opts.redirectTo ?? DEFAULT_REDIRECT, {
      headers: {
        'Cache-Control': 'no-store',
        ...opts.headers,
      },
    });
  else throw httpError(code, message, { headers: opts.headers });
}

/**
 * Throws a redirect or a 401 error based on the provided options.
 *
 * @param opts - The options for the function.
 * @param opts.redirect - If true, a redirect will be thrown.
 * @param opts.redirectTo - The URL to redirect to if `redirect` is true. Defaults to `DEFAULT_REDIRECT`.
 * @param opts.headers - Additional headers to include in the response.
 *
 * @throws Will throw a redirect if `opts.redirect` is true, otherwise will throw a 401 error.
 */
export function throwRedirectOr401(opts: {
  redirect?: boolean;
  redirectTo?: string;
  headers?: Record<string, string>;
}) {
  throwRedirectOrError(401, MESSAGE_401, opts);
}
export function throwRedirectOr403(opts: {
  redirect?: boolean;
  redirectTo?: string;
  headers?: Record<string, string>;
}) {
  throwRedirectOrError(403, MESSAGE_403, opts);
}
export function throwRedirectOr404(opts: {
  redirect?: boolean;
  redirectTo?: string;
  headers?: Record<string, string>;
}) {
  throwRedirectOrError(404, MESSAGE_404, opts);
}

/**
 * Whether a route param is safe to pass to a database query. Route params go straight into Prisma
 * `where` clauses, and Postgres rejects a NUL byte (and other control characters) in a text value
 * — without this check a crafted id like `a%00b` surfaces as an unhandled 500 instead of the
 * route's not-found response. No id or site name contains a control character, so a
 * param holding one is malformed input and gets the same response as an id that does not exist.
 */
// eslint-disable-next-line no-control-regex
const UNSAFE_ROUTE_PARAM_CHAR = /[\u0000-\u001f\u007f]/;

export function isSafeRouteParam(value: string): boolean {
  return !UNSAFE_ROUTE_PARAM_CHAR.test(value);
}

/**
 * Whether a Content-Type header's media type (the part before any `;` parameters, trimmed, in any
 * case) is `application/json`. The media type is compared exactly, so
 * `text/plain; a=application/json` and `multipart/form-data; boundary=application/json`
 * do not count.
 */
export function isJsonContentType(contentType: string | null | undefined): boolean {
  if (!contentType) return false;
  return contentType.split(';')[0].trim().toLowerCase() === 'application/json';
}

/**
 * The parsed JSON body, capped at `maxBytes` (default `maxBytes.jsonBody`): a Content-Length
 * over the cap is refused 413 before reading, and so is a body that grows past the cap while
 * streaming, so a missing or lying Content-Length cannot get around it.
 */
export async function readCappedJsonBody(
  request: Request,
  maxBytes = DEFAULT_PAYLOAD_LIMITS.maxBytes.jsonBody,
): Promise<unknown> {
  const declaredHeader = request.headers.get('content-length');
  const declared =
    declaredHeader !== null && /^\d+$/.test(declaredHeader.trim())
      ? Number(declaredHeader.trim())
      : undefined;
  if (declared !== undefined && declared > maxBytes) {
    throw httpError(413, 'payload too large');
  }
  const read = await readBytes(request, maxBytes);
  if (read === 'too_large') throw httpError(413, 'payload too large');
  try {
    return JSON.parse(new TextDecoder().decode(read.bytes));
  } catch {
    throw httpError(400, 'invalid request body');
  }
}

/**
 * Ensures that the request method is one of the accepted methods and that the request body is valid JSON.
 * Throws an error if the method is not accepted or if the content-type header is not 'application/json'.
 * The body is capped at `api.jobsApiLimits.payload.maxBytes.jsonBody` (4 MiB, 413 `payload too
 * large`), always enforced.
 *
 * @param {Request} request - The request object to validate.
 * @param {string[]} acceptMethods - An array of accepted HTTP methods.
 * @param {{ config?: AppConfig }} [opts] - `config` tunes the byte cap; the default applies without it.
 * @returns {Promise<any>} - A promise that resolves to the parsed JSON body of the request.
 * @throws {Error} - Throws a 405 error if the request method is not accepted.
 * @throws {Error} - Throws a 400 error if the content-type header is invalid or missing.
 * @throws {Error} - Throws a 400 error if the request body is not valid JSON.
 * @throws {Error} - Throws a 413 error if the request body is over the byte cap.
 */
export async function ensureJsonBodyFromMethod(
  request: Request,
  acceptMethods: string[],
  opts?: { config?: AppConfig },
) {
  if (!acceptMethods.includes(request.method)) throw error405();
  if (!isJsonContentType(request.headers.get('content-type')))
    throw httpError(400, 'invalid/missing content-type header');
  const maxBytes = opts?.config
    ? payloadLimits(opts.config).maxBytes.jsonBody
    : DEFAULT_PAYLOAD_LIMITS.maxBytes.jsonBody;
  try {
    return await readCappedJsonBody(request, maxBytes);
  } catch (err) {
    if (!(err instanceof Response && err.status === 413)) console.error(err);
    throw err;
  }
}

/**
 * Checks if the given FormDataEntryValue is a string with a type guard.
 *
 * @param value - The value to check, which can be a FormDataEntryValue or null.
 * @returns A boolean indicating whether the value is a string.
 */
export function formValueIsString(value: FormDataEntryValue | null): value is string {
  return typeof value === 'string';
}

function navItemExtensionIsEnabled(ctx: Context, item: SimpleNavItemType): boolean {
  return !item.extension || getExtensionConfig(ctx.$config, item.extension) !== undefined;
}

/**
 * Builds the client navigation configuration based on the provided context and navigation configuration.
 *
 * @param ctx - The context object containing user and scope information.
 * @param navConfig - An optional navigation configuration object with items array.
 * @returns A promise that resolves to the client deployment configuration's navigation object.
 *
 * This function performs the following steps:
 * 1. If no navigation configuration is provided, it returns an empty navigation object.
 * 2. Maps the navigation items, checking for scope requirements.
 * 3. Filters out any invalid navigation items.
 */
export async function buildClientNavigation(
  ctx: Context,
  navConfig?: Config['app']['navigation'],
): Promise<ClientDeploymentConfig['navigation']> {
  if (!navConfig || !ctx.user) {
    return { items: [], helpItem: undefined };
  }

  // Navigation is now always an object with items array
  const navConfigObj = navConfig as { items?: Array<SimpleNavItemType & { scopes?: string[] }> };
  const navItems = navConfigObj.items || [];
  const items = navItems
    .map((nav) => {
      if (nav.scopes && !userHasScopes(ctx.user, nav.scopes)) return undefined;
      if (!navItemExtensionIsEnabled(ctx, nav)) return undefined;
      return nav as SimpleNavItemType;
    })
    .filter((nav): nav is SimpleNavItemType => !!nav);

  // helpItem is processed separately in root.tsx with defaults applied
  return {
    items,
    helpItem: undefined,
  };
}

/**
 * Resolves the path of a navigation item the user can access, used by the
 * `/app` landing loader to avoid redirect loops when the configured
 * `defaultRoute` is gated by scopes the user does not have.
 *
 * Resolution order:
 * 1. If `navConfig.defaultRoute` is set, look up the item by `name` first, then
 *    by `path` (for legacy configs that put the path segment in `defaultRoute`).
 *    If the user has the item's `scopes` (or the item has no scopes), return
 *    its `path`.
 * 2. Otherwise walk `navConfig.items` in declared order and return the `path`
 *    of the first item the user can access.
 * 3. Returns `null` when no nav item is accessible; the caller is expected to
 *    render a fallback (e.g. an access-denied placeholder).
 *
 * The returned path is normalized to have no leading or trailing slashes so
 * callers can safely concatenate it as `/app/<path>` without producing
 * malformed URLs like `/app//dashboard` when a config author writes the path
 * with a leading slash.
 *
 * @param ctx - Context with the resolved user used for scope checks.
 * @param navConfig - Optional navigation configuration. MUST be the raw server
 *   config (e.g. `ctx.$config.app.navigation`) and NOT the output of
 *   `buildClientNavigation`. The client-facing navigation is already filtered
 *   and has its `scopes` field stripped, so passing it here would make every
 *   remaining item look ungated and silently bypass the access check.
 * @returns The relative nav path (without the `/app/` prefix and without any
 *          leading/trailing slashes) to redirect to, or `null` if no
 *          accessible nav item exists.
 */
export function resolveAccessibleDefaultRoute(
  ctx: Context,
  navConfig?: Config['app']['navigation'],
): string | null {
  if (!navConfig || !ctx.user) return null;

  const items: SimpleNavItemType[] = navConfig.items ?? [];
  if (items.length === 0) return null;

  const normalize = (value: string) => value.replace(/^\/+|\/+$/g, '');

  const userCanAccess = (item: SimpleNavItemType) =>
    navItemExtensionIsEnabled(ctx, item) &&
    (!item.scopes || item.scopes.length === 0 || userHasScopes(ctx.user, item.scopes));

  const defaultRoute = navConfig.defaultRoute;
  if (defaultRoute) {
    const target = normalize(defaultRoute);
    const configured =
      items.find((item) => normalize(item.name) === target) ??
      items.find((item) => normalize(item.path) === target);
    if (configured && userCanAccess(configured)) {
      return normalize(configured.path);
    }
    // else fall through to the first accessible item
  }

  const firstAccessible = items.find(userCanAccess);
  return firstAccessible ? normalize(firstAccessible.path) : null;
}

/**
 * Sanitizes user input by removing HTML tags and limiting length
 * @param text - The text to sanitize
 * @param maxLength - Maximum allowed length (default: 2000)
 * @returns Sanitized text
 */
export function sanitizeUserInput(text: string, maxLength: number = 2000): string {
  if (!text) return '';

  // Remove HTML tags first (before decoding entities)
  // This prevents decoded entities like &lt; and &gt; from being treated as tags
  let sanitized = text.replace(/<\/?[a-z][a-z0-9]*[^>]*>/gi, '');

  // Decode common HTML entities
  sanitized = sanitized
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (match, dec) => String.fromCharCode(dec))
    .replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => String.fromCharCode(parseInt(hex, 16)));

  // Trim and limit length
  sanitized = sanitized.trim();
  if (sanitized.length > maxLength) {
    sanitized = sanitized.substring(0, maxLength);
  }

  return sanitized;
}

/**
 * Bounds for the free-form work fields: generous enough for real works — large
 * collaboration author lists, submission metadata — while keeping stored rows small enough
 * that the DTOs that echo them stay cheap to serve.
 */
export const MAX_FIELD_ITEMS = 4096;
export const MAX_FIELD_ITEM_CHARS = 255;
export const MAX_FIELD_JSON_BYTES = 262_144;
export const MAX_CONTAINS_ITEMS = 1024;
