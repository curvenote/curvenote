/**
 * The registered cron endpoints.
 *
 * A cron endpoint is a scope `METHOD:/path` whose route verifies with `verifyCronRequest`, so it
 * accepts a cron token. Core registers the three `CronEndpointScopes`; an extension registers its
 * own with `ServerExtension.getCronEndpoints`. Under `api.machineTokenFormats.cron: scoped` the
 * tick mints a cron token only for a registered endpoint, and a row naming another is refused when
 * it is saved, so a free-text `target_scope` never becomes a token.
 */
import type { JobRegistration, ServerExtension } from '@curvenote/scms-core';
import { CronEndpointScopes, KnownJobTypes } from '@curvenote/scms-core/server';
import { CronJobTargetAuth, CronJobTargetType } from '@curvenote/scms-db';
import { cronTokenFormat } from '../jobs/profiles/formats.js';
import { getTokenProfiles } from '../jobs/profiles/registry.js';

export const CORE_CRON_ENDPOINTS: readonly string[] = Object.freeze(
  Object.values(CronEndpointScopes),
);

const METHOD = /^[A-Z]+$/;

/**
 * `POST:/v1/loopback` → `{ method: 'POST', path: '/v1/loopback' }`. null for no colon, a method
 * that is not upper-case letters, a path not starting with `/`, a `?`, or an empty, `.` or `..`
 * segment.
 */
export function parseCronEndpointScope(scope: string): { method: string; path: string } | null {
  if (typeof scope !== 'string') return null;
  const colon = scope.indexOf(':');
  if (colon < 0) return null;
  const method = scope.slice(0, colon);
  const path = scope.slice(colon + 1);
  if (!METHOD.test(method)) return null;
  if (!path.startsWith('/') || path.includes('?')) return null;
  const segments = path.slice(1).split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return null;
  }
  return { method, path };
}

/** Core endpoints plus each extension's. Throws naming the extension for a malformed scope. */
export function getCronEndpoints(extensions: ServerExtension[]): ReadonlySet<string> {
  const endpoints = new Set<string>(CORE_CRON_ENDPOINTS);
  for (const extension of extensions) {
    for (const scope of extension.getCronEndpoints?.() ?? []) {
      if (!parseCronEndpointScope(scope)) {
        throw new Error(
          `Extension ${extension.id} registers a cron endpoint that is not METHOD:/path: ${scope}`,
        );
      }
      endpoints.add(scope);
    }
  }
  return endpoints;
}

/** Job types a cron JOB row may not start under `cron: scoped`. */
const NEEDS_A_PERSON: ReadonlySet<string> = new Set([
  KnownJobTypes.PUBLISH,
  KnownJobTypes.UNPUBLISH,
]);

/**
 * Whether a cron JOB row's job type needs a person: it has a token profile (its worker would get a
 * job token, and the service account delegates nothing) or it is PUBLISH / UNPUBLISH (which check
 * the invoking user's scopes).
 */
export function cronJobNeedsAPerson(jobType: string, extensionJobs: JobRegistration[] = []) {
  return NEEDS_A_PERSON.has(jobType) || getTokenProfiles(extensionJobs).has(jobType);
}

export function unregisteredEndpointMessage(scope: string) {
  return `Cron endpoint ${scope} is not registered`;
}

export function jobNeedsAPersonMessage(jobType: string) {
  return `A cron JOB row cannot start ${jobType} under cron: scoped (it needs a job token for a person)`;
}

export const UNREGISTERED_TARGET_SCOPE = 'target_scope is not a registered cron endpoint';

export type CronJobTarget = {
  id?: string;
  target_type: CronJobTargetType;
  target_auth?: CronJobTargetAuth | null;
  target_scope?: string | null;
  job_type?: string | null;
};

/**
 * The save-time check of a cron row. An HTTP HANDSHAKE row must name a registered
 * endpoint; a JOB row may not start a job that needs a person. Under `cron: scoped` a failing row
 * gives a message (the caller answers 400); under `legacy` it logs one warning and passes.
 */
export function checkCronJobTarget(
  row: CronJobTarget,
  opts: {
    config: AppConfig;
    cronEndpoints: ReadonlySet<string>;
    extensionJobs?: JobRegistration[];
  },
): { ok: true } | { ok: false; message: string } {
  const scoped = cronTokenFormat(opts.config) === 'scoped';
  if (
    row.target_type === CronJobTargetType.HTTP &&
    row.target_auth === CronJobTargetAuth.HANDSHAKE &&
    !(row.target_scope && opts.cronEndpoints.has(row.target_scope))
  ) {
    if (scoped) return { ok: false, message: UNREGISTERED_TARGET_SCOPE };
    console.warn('[cron] unregistered target_scope', {
      id: row.id,
      target_scope: row.target_scope,
    });
  }
  if (
    row.target_type === CronJobTargetType.JOB &&
    row.job_type &&
    cronJobNeedsAPerson(row.job_type, opts.extensionJobs)
  ) {
    if (scoped) return { ok: false, message: jobNeedsAPersonMessage(row.job_type) };
    console.warn('[cron] JOB row needs a job token', { id: row.id, job_type: row.job_type });
  }
  return { ok: true };
}
