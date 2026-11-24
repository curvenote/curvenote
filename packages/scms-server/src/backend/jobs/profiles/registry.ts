/**
 * The token profile registry: core profiles plus each extension's
 * `JobRegistration.tokenProfile`, checked once when built.
 */
import type { JobRegistration, ProfileJob, TokenProfile } from '@curvenote/scms-core';
import {
  MAX_JOB_TOKEN_LIFETIME_SECONDS,
  MAX_JOB_TOKEN_TOTAL_SECONDS,
} from '../../machine-tokens/types.js';
import { CORE_TOKEN_PROFILES } from './core.js';

/** A job that exercises every optional field, to see which detail types a profile can give. */
const PROBE: ProfileJob = {
  id: 'probe-job',
  type: '',
  invokedBy: 'probe-user',
  workId: 'probe-work',
  workVersionId: 'probe-work-version',
  submissionId: 'probe-submission',
  siteId: 'probe-site',
  upload: { cdn: 'probe-cdn', keyPrefix: 'probe/' },
  runId: 'probe-run',
  states: ['PROBE'],
};

function checkProfile(profile: TokenProfile, where: string) {
  if (
    !Number.isInteger(profile.ttlSeconds) ||
    profile.ttlSeconds <= 0 ||
    profile.ttlSeconds > MAX_JOB_TOKEN_LIFETIME_SECONDS
  ) {
    throw new Error(
      `${where}: ttlSeconds must be 1 to ${MAX_JOB_TOKEN_LIFETIME_SECONDS} (job tokens are short-lived)`,
    );
  }
  const { maxTotalSeconds } = profile;
  if (
    maxTotalSeconds !== undefined &&
    (!Number.isInteger(maxTotalSeconds) ||
      maxTotalSeconds < profile.ttlSeconds ||
      maxTotalSeconds > MAX_JOB_TOKEN_TOTAL_SECONDS)
  ) {
    throw new Error(
      `${where}: maxTotalSeconds must be ttlSeconds to ${MAX_JOB_TOKEN_TOTAL_SECONDS} (a renewal chain ends there)`,
    );
  }
  const details = profile.details({ ...PROBE, type: profile.jobType });
  if (details.some((detail) => detail.type === 'endpoint')) {
    throw new Error(`${where}: an endpoint detail is not delegable (cron tokens only)`);
  }
}

/**
 * Core + extension profiles. Throws on a duplicate job type, an extension overriding a core type,
 * profile.jobType ≠ registration.jobType, an endpoint detail, or a lifetime over the maximum.
 */
export function getTokenProfiles(
  extensionJobs: JobRegistration[],
): ReadonlyMap<string, TokenProfile> {
  const profiles = new Map<string, TokenProfile>();
  for (const profile of Object.values(CORE_TOKEN_PROFILES)) {
    checkProfile(profile, `Core token profile ${profile.jobType}`);
    profiles.set(profile.jobType, profile);
  }
  const seen = new Set<string>();
  for (const registration of extensionJobs) {
    const { jobType, tokenProfile } = registration;
    if (seen.has(jobType)) {
      throw new Error(`Job type ${jobType} is registered by more than one extension`);
    }
    seen.add(jobType);
    if (!tokenProfile) continue;
    const where = `Token profile of extension job type ${jobType}`;
    if (jobType in CORE_TOKEN_PROFILES) throw new Error(`${where} overrides a core profile`);
    if (tokenProfile.jobType !== jobType) {
      throw new Error(`${where} names another job type (${tokenProfile.jobType})`);
    }
    checkProfile(tokenProfile, where);
    profiles.set(jobType, tokenProfile);
  }
  return profiles;
}

/** The profile for a job type, or null for a job that runs inside the SCMS. */
export function profileFor(jobType: string, extensionJobs: JobRegistration[]): TokenProfile | null {
  return getTokenProfiles(extensionJobs).get(jobType) ?? null;
}
