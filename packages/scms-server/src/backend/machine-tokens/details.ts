/**
 * Authorization details: their shape, the grants they give, and whether one set reaches
 * further than another.
 */
import { ACTION_SCOPES } from '@curvenote/scms-core/server';
import type { AuthorizationDetail } from '@curvenote/scms-core/server';
import { isUploadPrefix } from '../authz/authorize.js';
import type { Grant, ResourceSelector } from '../authz/types.js';

const DETAIL_TYPES = new Set<string>(Object.keys(ACTION_SCOPES));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** One detail of a known type with the fields its type needs and string `actions`. */
export function isAuthorizationDetail(value: unknown): value is AuthorizationDetail {
  if (!isRecord(value) || typeof value.type !== 'string' || !DETAIL_TYPES.has(value.type)) {
    return false;
  }
  if (!isStringArray(value.actions)) return false;
  switch (value.type) {
    case 'upload':
      return (
        isNonEmptyString(value.cdn) &&
        typeof value.key_prefix === 'string' &&
        isUploadPrefix(value.key_prefix)
      );
    case 'endpoint':
      return isNonEmptyString(value.method) && isNonEmptyString(value.path);
    case 'submission':
      return (
        isNonEmptyString(value.id) && (value.states === undefined || isStringArray(value.states))
      );
    default:
      return isNonEmptyString(value.id);
  }
}

/** An array of valid details (every upload prefix safe). */
export function isAuthorizationDetails(value: unknown): value is AuthorizationDetail[] {
  return Array.isArray(value) && value.every(isAuthorizationDetail);
}

function selectorFor(detail: AuthorizationDetail): ResourceSelector {
  switch (detail.type) {
    case 'upload':
      return { kind: 'upload', cdn: detail.cdn, keyPrefix: detail.key_prefix };
    case 'endpoint':
      return { kind: 'endpoint', method: detail.method, path: detail.path };
    default:
      return { kind: detail.type, id: detail.id };
  }
}

/**
 * Whether a job token may carry these details: valid, and none an `endpoint` (cron power is
 * carried only by a cron token, and a job token never delegates it).
 */
export function isJobTokenDetails(value: unknown): value is AuthorizationDetail[] {
  return isAuthorizationDetails(value) && value.every((detail) => detail.type !== 'endpoint');
}

/**
 * One grant per known action, `via: 'token'`. An action not in `ACTION_SCOPES` gives no grant, and
 * neither does a detail that fails `isAuthorizationDetail` (this is exported, so it checks its own
 * input: a `__proto__` or `constructor` type never reaches the table).
 */
export function grantsFromDetails(details: AuthorizationDetail[]): Grant[] {
  if (!Array.isArray(details)) return [];
  return details.filter(isAuthorizationDetail).flatMap((detail) => {
    const table = ACTION_SCOPES[detail.type] as Record<string, string>;
    return detail.actions
      .filter((action) => Object.prototype.hasOwnProperty.call(table, action))
      .map((action) => ({
        scope: table[action],
        resource: selectorFor(detail),
        via: 'token' as const,
      }));
  });
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)];
}

/** One detail with only the members its type defines, its actions (and states) without repeats. */
function canonicalDetail(detail: AuthorizationDetail): AuthorizationDetail {
  const actions = uniqueStrings(detail.actions);
  switch (detail.type) {
    case 'upload':
      return { type: 'upload', cdn: detail.cdn, key_prefix: detail.key_prefix, actions };
    case 'endpoint':
      return { type: 'endpoint', method: detail.method, path: detail.path, actions };
    case 'submission':
      return detail.states === undefined
        ? { type: 'submission', id: detail.id, actions }
        : { type: 'submission', id: detail.id, actions, states: uniqueStrings(detail.states) };
    default:
      return {
        type: detail.type,
        id: (detail as { id: string }).id,
        actions,
      } as AuthorizationDetail;
  }
}

/**
 * Details rebuilt with only the members each type defines (a member a caller made up is
 * dropped, so it is never signed) and without duplicate details or actions, in their first order.
 * For details that already passed `isAuthorizationDetails`.
 */
export function canonicalDetails(details: AuthorizationDetail[]): AuthorizationDetail[] {
  const seen = new Set<string>();
  const out: AuthorizationDetail[] = [];
  for (const detail of details.map(canonicalDetail)) {
    const key = JSON.stringify(detail);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(detail);
  }
  return out;
}

/** Whether `held` reaches everything `wanted` does: the same resource (or an upload prefix under its own) and no other action. */
export function detailCovers(held: AuthorizationDetail, wanted: AuthorizationDetail): boolean {
  if (held.type !== wanted.type) return false;
  if (!wanted.actions.every((action) => held.actions.includes(action))) return false;
  switch (wanted.type) {
    case 'upload': {
      const h = held as Extract<AuthorizationDetail, { type: 'upload' }>;
      return (
        h.cdn === wanted.cdn &&
        isUploadPrefix(wanted.key_prefix) &&
        isUploadPrefix(h.key_prefix) &&
        wanted.key_prefix.startsWith(h.key_prefix)
      );
    }
    case 'endpoint': {
      const h = held as Extract<AuthorizationDetail, { type: 'endpoint' }>;
      return h.method === wanted.method && h.path === wanted.path;
    }
    case 'submission': {
      const h = held as Extract<AuthorizationDetail, { type: 'submission' }>;
      if (h.id !== wanted.id) return false;
      if (h.states === undefined) return true;
      return wanted.states !== undefined && wanted.states.every((s) => h.states!.includes(s));
    }
    default:
      return (held as { id: string }).id === wanted.id;
  }
}

/** The wanted details that no held detail covers: empty when `wanted` reaches no further. */
export function widerThan(
  wanted: AuthorizationDetail[],
  held: AuthorizationDetail[],
): AuthorizationDetail[] {
  return wanted.filter((detail) => !held.some((h) => detailCovers(h, detail)));
}
