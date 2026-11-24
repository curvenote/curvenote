/**
 * `api.jobReaper`: the stale job reaper's mode, per-type thresholds and batch cap. Pure,
 * so a request path (the renewal route's activity touch) can read it without the reaper's imports.
 */
import { KnownJobTypes } from '@curvenote/scms-core/server';

export type JobReaperMode = 'off' | 'dry-run' | 'on';

/** No threshold may be shorter: a job's own worker needs time to report. */
export const MIN_REAPER_THRESHOLD_MINUTES = 15;
export const DEFAULT_REAPER_MAX_PER_RUN = 100;
export const MAX_REAPER_MAX_PER_RUN = 500;
/** How many reaped jobs a summary lists by id (`reaped_count` counts them all). */
export const REAPER_SUMMARY_LIST_LIMIT = 100;

/** Job types the reaper may never reap: itself, and the cleanup job it enqueues. */
const NEVER_REAPED: ReadonlySet<string> = new Set([
  KnownJobTypes.REAP_STALE_JOBS,
  KnownJobTypes.JOB_FAILED_DEFAULT,
]);

export type JobReaperConfig = {
  mode: JobReaperMode;
  thresholdsMinutes: Readonly<Record<string, number>>;
  maxPerRun: number;
};

/** `api.jobReaper` is invalid. The message names config paths, never values. */
export class JobReaperConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JobReaperConfigError';
  }
}

const BASE = 'api.jobReaper';

/**
 * `api.jobReaper` with its defaults: mode off, no thresholds, 100 per run. A mode other than
 * `dry-run` or `on` reads as off. Throws a `JobReaperConfigError` (path only) for a threshold
 * that is not an integer of at least 15, a listed REAP_STALE_JOBS or JOB_FAILED_DEFAULT, or a
 * maxPerRun that is not an integer from 1 to 500.
 */
export function jobReaperConfig(config: AppConfig): JobReaperConfig {
  const api = (config as { api?: Record<string, unknown> } | undefined)?.api;
  const block = (api?.jobReaper ?? {}) as Record<string, unknown>;
  const mode: JobReaperMode = block.mode === 'on' || block.mode === 'dry-run' ? block.mode : 'off';

  const thresholds = block.thresholdsMinutes ?? {};
  if (typeof thresholds !== 'object' || thresholds === null || Array.isArray(thresholds)) {
    throw new JobReaperConfigError(`${BASE}.thresholdsMinutes must be an object`);
  }
  const thresholdsMinutes: Record<string, number> = {};
  for (const [jobType, minutes] of Object.entries(thresholds)) {
    const path = `${BASE}.thresholdsMinutes.${jobType}`;
    if (NEVER_REAPED.has(jobType)) {
      throw new JobReaperConfigError(`${path}: this job type is never reaped`);
    }
    if (
      typeof minutes !== 'number' ||
      !Number.isInteger(minutes) ||
      minutes < MIN_REAPER_THRESHOLD_MINUTES
    ) {
      throw new JobReaperConfigError(
        `${path} must be an integer of at least ${MIN_REAPER_THRESHOLD_MINUTES} minutes`,
      );
    }
    thresholdsMinutes[jobType] = minutes;
  }

  const maxPerRun = block.maxPerRun ?? DEFAULT_REAPER_MAX_PER_RUN;
  if (
    typeof maxPerRun !== 'number' ||
    !Number.isInteger(maxPerRun) ||
    maxPerRun < 1 ||
    maxPerRun > MAX_REAPER_MAX_PER_RUN
  ) {
    throw new JobReaperConfigError(
      `${BASE}.maxPerRun must be an integer from 1 to ${MAX_REAPER_MAX_PER_RUN}`,
    );
  }
  return { mode, thresholdsMinutes, maxPerRun };
}
