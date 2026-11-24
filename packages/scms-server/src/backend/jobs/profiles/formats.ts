/**
 * Per-flow token format flags, `api.machineTokenFormats`. Every flow reads `legacy`
 * unless set. Each says what the SCMS mints, or for `inProcess` how in-process
 * handlers are authorized; acceptance never depends on them.
 */
import type { JobRegistration } from '@curvenote/scms-core';
import { getTokenProfiles } from './registry.js';

export type MachineTokenFormat = 'legacy' | 'scoped';

const warned = new Set<string>();

function formats(config: AppConfig): Record<string, unknown> {
  const value = (config as { api?: { machineTokenFormats?: unknown } }).api?.machineTokenFormats;
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** `api.machineTokenFormats.queue`: `stamp` or `legacy` (the default, and anything else). */
export function queueMessageFormat(config: AppConfig): 'legacy' | 'stamp' {
  return formats(config).queue === 'stamp' ? 'stamp' : 'legacy';
}

/** `api.machineTokenFormats.cron`: `scoped` or `legacy` (the default, and anything else). */
export function cronTokenFormat(config: AppConfig): MachineTokenFormat {
  return formats(config).cron === 'scoped' ? 'scoped' : 'legacy';
}

/**
 * `api.machineTokenFormats.inProcess`: `recheck` or `legacy` (the default, and anything
 * else). Under `recheck` an in-process handler's context carries `$queueJob` and no handshake, and
 * PUBLISH / UNPUBLISH re-check the invoking user's scopes when they run. Mints nothing.
 */
export function inProcessFormat(config: AppConfig): 'legacy' | 'recheck' {
  return formats(config).inProcess === 'recheck' ? 'recheck' : 'legacy';
}

/**
 * The flag as set, `api.machineTokenFormats.jobs[jobType]`: `scoped`, or `legacy` (missing or
 * anything else). For a caller that already holds the type's token profile (`issueJobCredential`);
 * everyone else reads `jobTokenFormat`, which also needs the type to have one.
 */
export function jobTokenFormatFlag(config: AppConfig, jobType: string): MachineTokenFormat {
  const jobs = formats(config).jobs;
  if (!jobs || typeof jobs !== 'object' || Array.isArray(jobs)) return 'legacy';
  if (!Object.prototype.hasOwnProperty.call(jobs, jobType)) return 'legacy';
  return (jobs as Record<string, unknown>)[jobType] === 'scoped' ? 'scoped' : 'legacy';
}

/**
 * `api.machineTokenFormats.jobs[jobType]`: missing or unknown → `legacy`. `scoped` for a type with
 * no token profile (core, or among `extensionJobs`) reads `legacy` and warns once per process,
 * naming the type.
 */
export function jobTokenFormat(
  config: AppConfig,
  jobType: string,
  extensionJobs: JobRegistration[] = [],
): MachineTokenFormat {
  if (jobTokenFormatFlag(config, jobType) !== 'scoped') return 'legacy';
  if (getTokenProfiles(extensionJobs).has(jobType)) return 'scoped';
  if (!warned.has(jobType)) {
    warned.add(jobType);
    console.warn(
      `[machine-tokens] api.machineTokenFormats.jobs.${jobType} is scoped, but ${jobType} has no token profile: using legacy`,
    );
  }
  return 'legacy';
}

/** Tests only: forget which job types have been warned about. */
export function resetMachineTokenFormatWarnings(): void {
  warned.clear();
}
