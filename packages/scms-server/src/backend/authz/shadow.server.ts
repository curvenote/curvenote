/**
 * The authz shadow: `authorize()` decides each scope-helper call beside the helper, and
 * a disagreement is recorded with a reason. The helper's own answer is always the one returned.
 *
 * `api.authzShadow` (schema default `off`) is read by `noteAuthzRequest`, which `Context`'s user
 * setters call, and kept with that user object (as are the service account id and the route), so
 * one request's config never decides another's. A user object no request noted is not shadowed.
 * With `off`, `shadowCheck` returns before building anything. With `log`, each disagreement is one
 * `console.info('[authz-shadow]', JSON.stringify(record))` line; identical records (on the same
 * route) within `AUTHZ_SHADOW_DEDUPE_MS` are counted, and the next one emitted carries the count. A
 * record holds the route pattern React Router matched (else the pathname with id-like segments
 * redacted), the principal kind, the user id and system role, the scope, the resource, both answers
 * and a reason: never a token, a header, an email, a name or a query string.
 *
 * A request with no user is the anonymous principal: the ANON role's scopes as cached by
 * `primeAnonScopes`. With no user object to keep its state, `withContext` notes the request itself,
 * and a check for no user is shadowed only when its caller passes that request (`opts.request`).
 *
 * Nothing here throws: an error inside the shadow writes one `[authz-shadow] error` line per
 * process and is otherwise ignored.
 *
 * The enforcement modes live here too: `authzEnforceMode(helper)` reads
 * `api.authzEnforce` from the config the process loaded (`getConfig` notes it in
 * `loadedConfig.server.ts`), so a helper answers in the same mode in every process and on the first
 * request, whatever wrapper the code went through; no request changes it. Before the config
 * is loaded (no request has been served: a helper called then logs one warning), and for any
 * missing or unknown value, it is `bypass`.
 *
 * The shadow's own mode (`api.authzShadow`) is still read per request and kept with the user object
 * (or the request) that request noted: it never decides an answer, and code that runs outside a
 * noted request is simply not shadowed, so it does not depend on what the process served before.
 */
import { system } from '@curvenote/scms-core/server';
import { decide } from './authorize.js';
import { currentAnonScopes } from './anonScopes.server.js';
import { anonymousPrincipal, principalForUser } from './principal.server.js';
import { effectiveSystemScopes } from './systemScopes.server.js';
import { loadedAuthzConfig, loadedAuthzConfigVersion } from './loadedConfig.server.js';
import type { Decision, Grant, Need, Principal, PrincipalUser, ResourceRef } from './types.js';

export type AuthzShadowMode = 'off' | 'log'; // config api.authzShadow, schema default 'off'
export type AuthzShadowReason =
  | 'admin_bypass' // legacy true only through system:admin
  | 'service_account' // same, for the submissions service account (handshake requests)
  | 'system_role_all_grant' // authorize true through a raw site:/work: scope on a system role
  | 'custom_role_all_grant' // authorize true through a raw site:/work: scope on a custom role
  | 'anon_role_grant' // legacy false, authorize true through a scope on the ANON role
  | 'unexplained';
export type AuthzShadowRecord = {
  helper: 'userHasScope' | 'userHasSiteScope' | 'userHasWorkScope' | (string & {});
  route: { method: string; path: string } | null; // route pattern, else the redacted pathname
  principal: Principal['kind'];
  user_id?: string;
  system_role?: string;
  scope: string;
  resource: { kind: ResourceRef['kind']; id?: string };
  legacy: boolean;
  authorize: boolean;
  reason: AuthzShadowReason;
  suppressed: number; // identical records dropped since the last one
};

type ShadowConfig = {
  api?: {
    authzShadow?: string;
    authzEnforce?: unknown;
    submissionsServiceAccount?: { id?: string };
  };
};

/** Which helper a mode applies to (config `api.authzEnforce.<helper>`). */
export type AuthzEnforceHelper = 'work' | 'site' | 'general';
/** bypass: today's answer (system:admin passes everything). scopes: authorize() over explicit grants. */
export type AuthzEnforceMode = 'bypass' | 'scopes';
export type AuthzEnforceModes = Record<AuthzEnforceHelper, AuthzEnforceMode>;

const ENFORCE_HELPERS: readonly AuthzEnforceHelper[] = ['work', 'site', 'general'];
const ALL_BYPASS: Readonly<AuthzEnforceModes> = Object.freeze({
  work: 'bypass',
  site: 'bypass',
  general: 'bypass',
});

export const AUTHZ_SHADOW_TAG = '[authz-shadow]';
export const AUTHZ_SHADOW_DEDUPE_MS = 600_000;
const DEDUPE_MAX_KEYS = 1_000;

/** What one request's `noteAuthzRequest` read, kept with its user object. Only `log` is kept. */
type NotedRequest = {
  serviceAccountId: string | undefined;
  route: { method: string; path: string };
};

let sink: ((record: AuthzShadowRecord) => void) | null = null;
/** The modes of the loaded config, and the loaded config's version they were read from. */
let enforceFromConfig: { version: number; modes: Readonly<AuthzEnforceModes> } | null = null;
let modeBeforeConfigReported = false;
/** `setAuthzEnforceForTests`: wins over the config while set. */
let enforceForTests: Partial<AuthzEnforceModes> | null = null;
let errorReported = false;
/** `withoutAuthzShadow` depth: synchronous, so it never leaks into another request. */
let suspended = 0;
const noted = new WeakMap<object, NotedRequest>();
const recent = new Map<string, { at: number; suppressed: number }>();

/** Missing or unknown → 'off'. */
export function authzShadowMode(config: { api?: { authzShadow?: string } }): AuthzShadowMode {
  return config?.api?.authzShadow === 'log' ? 'log' : 'off';
}

/** Each helper's mode from a config: `scopes` only when the entry is exactly 'scopes'. */
export function authzEnforceModes(config: { api?: { authzEnforce?: unknown } }): AuthzEnforceModes {
  const entry = config?.api?.authzEnforce;
  const modes = { ...ALL_BYPASS };
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return modes;
  for (const helper of ENFORCE_HELPERS) {
    if ((entry as Record<string, unknown>)[helper] === 'scopes') modes[helper] = 'scopes';
  }
  return modes;
}

/** The loaded config's modes; all `bypass`, with one warning, before it is loaded. */
function loadedModes(): Readonly<AuthzEnforceModes> {
  const config = loadedAuthzConfig();
  if (!config) {
    if (!modeBeforeConfigReported) {
      modeBeforeConfigReported = true;
      try {
        console.warn(
          '[authz-enforce]',
          'a scope helper ran before the config was loaded: every mode reads bypass',
        );
      } catch {
        // never let the mode read break a request
      }
    }
    return ALL_BYPASS;
  }
  const version = loadedAuthzConfigVersion();
  if (enforceFromConfig?.version !== version) {
    let modes: Readonly<AuthzEnforceModes> = ALL_BYPASS;
    try {
      modes = Object.freeze(authzEnforceModes(config));
    } catch (err) {
      reportError(err);
    }
    enforceFromConfig = { version, modes };
  }
  return enforceFromConfig.modes;
}

/**
 * The mode a scope helper answers in: the tests' override, else the config the process
 * loaded, else `bypass`. Never the config of the request being served.
 */
export function authzEnforceMode(helper: AuthzEnforceHelper): AuthzEnforceMode {
  return enforceForTests?.[helper] ?? loadedModes()[helper] ?? 'bypass';
}

/** Whether any helper answers in `scopes` mode (`withContext` then primes the ANON scopes). */
export function anyAuthzEnforceScopes(): boolean {
  return ENFORCE_HELPERS.some((helper) => authzEnforceMode(helper) === 'scopes');
}

/** Tests only: set some helpers' modes over the config; null clears the override. */
export function setAuthzEnforceForTests(modes: Partial<AuthzEnforceModes> | null): void {
  enforceForTests = modes ? { ...modes } : null;
}

/**
 * Whether the shadow runs for this user object: a request noted it with `log`. With no user, for
 * the request object `withContext` noted. Callers check it first, so with `off` they
 * build no need either.
 */
export function isAuthzShadowOn(user: object | null | undefined, request?: object | null): boolean {
  if (suspended !== 0) return false;
  if (user) return noted.has(user);
  return !!request && noted.has(request);
}

/** The noted state for this check: the user's, else (no user) the request's. */
function notedFor(user: object | null | undefined, request?: object | null) {
  if (user) return noted.get(user);
  return request ? noted.get(request) : undefined;
}

function reportError(err: unknown) {
  if (errorReported) return;
  errorReported = true;
  try {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : 'unknown error';
    console.error(AUTHZ_SHADOW_TAG, 'error', message);
  } catch {
    // never let the shadow break a request
  }
}

/** A path segment that may be an id or a capability: hex or a UUID, or long with a digit, or long. */
function looksLikeId(segment: string): boolean {
  if (/^[0-9a-f-]{12,}$/i.test(segment)) return true;
  if (segment.length >= 8 && /\d/.test(segment)) return true;
  return segment.length >= 24;
}

/** The pathname with each id-like segment replaced by `:id` (a magic link's token, a work id). */
export function redactPath(pathname: string): string {
  return pathname
    .split('/')
    .map((segment) => (looksLikeId(segment) ? ':id' : segment))
    .join('/');
}

/**
 * Called from Context's user setters. With `log`, keeps the request's method and route (the route
 * pattern when given, else the redacted pathname) and api.submissionsServiceAccount.id with this
 * user object (WeakMap); with `off`, forgets the user. Nothing outside this user object changes.
 * With no user (`withContext` for a request with no user) the same is kept with the
 * request object, for the anonymous principal's checks that pass it.
 */
export function noteAuthzRequest(
  user: object | undefined,
  request: Request,
  config: ShadowConfig,
  opts: { routePattern?: string } = {},
): void {
  try {
    const key: object | undefined =
      user && typeof user === 'object'
        ? user
        : request && typeof request === 'object'
          ? request
          : undefined;
    if (!key) return;
    if (authzShadowMode(config ?? {}) === 'off') {
      noted.delete(key);
      return;
    }
    const path =
      typeof opts.routePattern === 'string' && opts.routePattern.length > 0
        ? opts.routePattern
        : redactPath(new URL(request.url).pathname);
    noted.set(key, {
      serviceAccountId: config?.api?.submissionsServiceAccount?.id,
      route: { method: request.method, path },
    });
  } catch (err) {
    reportError(err);
  }
}

/**
 * Runs `fn` (synchronous) with the shadow off, then turns it back on, even if `fn` throws. For the
 * access diff, which calls the real helpers to read their answers and records its own rows.
 */
export function withoutAuthzShadow<T>(fn: () => T): T {
  suspended += 1;
  try {
    return fn();
  } finally {
    suspended -= 1;
  }
}

/** Tests only: capture records instead of logging. Pass null to restore the log sink. Either way the dedupe window and the one error line start afresh. */
export function setAuthzShadowSink(next: ((record: AuthzShadowRecord) => void) | null): void {
  sink = next;
  recent.clear();
  errorReported = false;
}

/**
 * Why `legacy` and `decision` disagree. The service account is the one the user's request config
 * named (`noteAuthzRequest`), unless `opts.serviceAccountId` names it (the access diff, which has
 * no request).
 */
export function classifyDisagreement(
  user: PrincipalUser | null | undefined,
  need: Need,
  legacy: boolean,
  decision: Decision,
  opts: { serviceAccountId?: string } = {},
): AuthzShadowReason {
  if (legacy && !decision.allowed && user) {
    const holdsAdmin = effectiveSystemScopes(user).includes(system.admin);
    const accountId = opts.serviceAccountId ?? noted.get(user)?.serviceAccountId;
    if (holdsAdmin && !!accountId && user.id === accountId) return 'service_account';
    if (holdsAdmin) return 'admin_bypass';
  }
  if (!legacy && decision.allowed) {
    if (decision.grant?.via === 'system_role') return 'system_role_all_grant';
    if (decision.grant?.via === 'custom_role') return 'custom_role_all_grant';
    if (decision.grant?.via === 'anon_role') return 'anon_role_grant';
  }
  return 'unexplained';
}

function resourceSummary(resource: ResourceRef): AuthzShadowRecord['resource'] {
  return 'id' in resource ? { kind: resource.kind, id: resource.id } : { kind: resource.kind };
}

function emit(record: Omit<AuthzShadowRecord, 'suppressed'>) {
  // The route (the pattern React Router matched) is part of the key: the shadow report's
  // allow-list entries match by route, so one disagreement on two routes is two records. The keys
  // are bounded (DEDUPE_MAX_KEYS), so many routes cost memory no more than many scopes do.
  const key = JSON.stringify(record);
  const now = Date.now();
  const previous = recent.get(key);
  if (previous && now - previous.at < AUTHZ_SHADOW_DEDUPE_MS) {
    previous.suppressed += 1;
    return;
  }
  recent.delete(key);
  recent.set(key, { at: now, suppressed: 0 });
  while (recent.size > DEDUPE_MAX_KEYS) {
    const oldest = recent.keys().next().value;
    if (oldest === undefined) break;
    recent.delete(oldest);
  }
  const out: AuthzShadowRecord = { ...record, suppressed: previous?.suppressed ?? 0 };
  if (sink) sink(out);
  else console.info(AUTHZ_SHADOW_TAG, JSON.stringify(out));
}

/**
 * Options for `shadowCheck` and `shadowCheckAny`. `extra` builds grants the user object does not
 * carry (a thunk, called inside the catch, so it never throws into the request); `request` is the
 * request `withContext` noted for a check with no user.
 */
export type ShadowCheckOptions = {
  extra?: () => Grant[];
  request?: object | null;
};

/**
 * Records a disagreement (never an agreement). Never throws. Returns nothing: the caller keeps
 * `legacy`. The need is built here, inside the catch: a helper given a bad argument returns its
 * legacy answer, and building the need from that argument must not throw into the request.
 *
 * A check with no user is the anonymous principal: the ANON role's scopes as cached by
 * `primeAnonScopes`, shadowed when `opts.request` is the request `withContext` noted.
 * `opts.extra` builds grants the user object does not carry, such as the site's virtual roles
 * (`virtualSiteRoleGrants`).
 */
export function shadowCheck(
  helper: string,
  user: PrincipalUser | null | undefined,
  needFor: () => Need,
  legacy: boolean,
  opts?: ShadowCheckOptions,
): void {
  if (!isAuthzShadowOn(user, opts?.request)) return;
  try {
    const need = needFor();
    const principal = principalFor(user, opts?.extra);
    const decision = decide(principal, need.scope, need.resource);
    if (decision.allowed === legacy) return;
    emit(recordFor(helper, user, principal, need, legacy, decision, opts?.request));
  } catch (err) {
    reportError(err);
  }
}

/**
 * As `shadowCheck`, but the new answer is allowed when any need is allowed: for a check
 * with alternatives, such as `canReadJob` (the job's `job:read`, or `site:submissions:read` on one of
 * its sites). A record names the need that allowed it, or the first need when none did. An empty
 * list records nothing. Never throws: as with `shadowCheck`, the needs (and any extra grants) are
 * built inside the catch.
 */
export function shadowCheckAny(
  helper: string,
  user: PrincipalUser | null | undefined,
  needsFor: () => Need[],
  legacy: boolean,
  opts?: ShadowCheckOptions,
): void {
  if (!isAuthzShadowOn(user, opts?.request)) return;
  try {
    const needs = needsFor();
    if (needs.length === 0) return;
    const principal = principalFor(user, opts?.extra);
    const decisions = needs.map((need) => ({
      need,
      decision: decide(principal, need.scope, need.resource),
    }));
    const allowed = decisions.find(({ decision }) => decision.allowed);
    if (!!allowed === legacy) return;
    const { need, decision } = allowed ?? decisions[0];
    emit(recordFor(helper, user, principal, need, legacy, decision, opts?.request));
  } catch (err) {
    reportError(err);
  }
}

function principalFor(
  user: PrincipalUser | null | undefined,
  extraFor: (() => Grant[]) | undefined,
): Principal {
  const extra = extraFor ? extraFor() : [];
  if (!user) return anonymousPrincipal(currentAnonScopes(), extra);
  return extra.length > 0 ? principalForUser(user, extra) : principalForUser(user);
}

function recordFor(
  helper: string,
  user: PrincipalUser | null | undefined,
  principal: Principal,
  need: Need,
  legacy: boolean,
  decision: Decision,
  request: object | null | undefined,
): Omit<AuthzShadowRecord, 'suppressed'> {
  return {
    helper,
    route: notedFor(user, request)?.route ?? null,
    principal: principal.kind,
    ...(user ? { user_id: user.id, system_role: user.system_role ?? undefined } : {}),
    scope: need.scope,
    resource: resourceSummary(need.resource),
    legacy,
    authorize: decision.allowed,
    reason: classifyDisagreement(user, need, legacy, decision),
  };
}
