/**
 * Core token profiles: the core job types whose worker runs outside the SCMS, and the
 * core types that run inside it (no job token, only the queue stamp).
 */
import { KnownJobTypes } from '@curvenote/scms-core/server';
import type { AuthorizationDetail, TokenProfile } from '@curvenote/scms-core/server';
import { isUploadPrefix } from '../../authz/authorize.js';

/** The upload prefix with its trailing '/'. Throws on an empty or unsafe prefix ('/x', 'a/../b', 'a//b', 'a/./b'). */
export function normalizeUploadPrefix(keyPrefix: string): string {
  const prefix =
    typeof keyPrefix === 'string' && !keyPrefix.endsWith('/') ? `${keyPrefix}/` : keyPrefix;
  if (!isUploadPrefix(prefix)) {
    throw new Error('Unsafe upload key prefix: empty, absolute, or with an empty, . or .. segment');
  }
  return prefix;
}

const jobUpdate = (id: string): AuthorizationDetail => ({ type: 'job', id, actions: ['update'] });

export const CORE_TOKEN_PROFILES: { CONVERTER_TASK: TokenProfile; CHECK: TokenProfile } = {
  CONVERTER_TASK: {
    jobType: KnownJobTypes.CONVERTER_TASK,
    client: 'task-converter',
    ttlSeconds: 3600,
    renewable: true,
    details(job) {
      const details: AuthorizationDetail[] = [jobUpdate(job.id)];
      if (job.workVersionId) {
        details.push({
          type: 'work_version',
          id: job.workVersionId,
          actions: ['files:write', 'contains:write'],
        });
      }
      if (job.upload) {
        details.push({
          type: 'upload',
          cdn: job.upload.cdn,
          key_prefix: normalizeUploadPrefix(job.upload.keyPrefix),
          actions: ['stage', 'commit'],
        });
      }
      return details;
    },
  },
  /** Job `update` only. */
  CHECK: {
    jobType: KnownJobTypes.CHECK,
    client: 'check-worker',
    ttlSeconds: 3600,
    renewable: false,
    details: (job) => [jobUpdate(job.id)],
  },
};

/** Core job types that run inside the SCMS: no job token. */
export const IN_PROCESS_CORE_JOB_TYPES: readonly string[] = Object.freeze([
  KnownJobTypes.CLI_CHECK,
  KnownJobTypes.PUBLISH,
  KnownJobTypes.UNPUBLISH,
  KnownJobTypes.LOOPBACK,
  KnownJobTypes.JOB_FAILED_DEFAULT,
  // The stale job reaper, from a cron JOB row (no job token, no person)
  KnownJobTypes.REAP_STALE_JOBS,
  KnownJobTypes.PEER_SUBMIT,
  KnownJobTypes.PEER_FETCH_FILES,
  KnownJobTypes.PEER_STATUS,
  KnownJobTypes.PEER_DELIVER,
  // The link metadata cache's fetches, queued by register-works (no job token, no person needed)
  KnownJobTypes.FETCH_LINK_METADATA,
]);
