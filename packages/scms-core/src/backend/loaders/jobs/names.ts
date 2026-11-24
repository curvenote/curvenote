export const KnownJobTypes = {
  CHECK: 'CHECK',
  CLI_CHECK: 'CLI_CHECK',
  PUBLISH: 'PUBLISH',
  UNPUBLISH: 'UNPUBLISH',
  CONVERTER_TASK: 'CONVERTER_TASK',
  /** Dispatch loopback test — handler simulates async work over ~8 seconds, updating status along the way. */
  LOOPBACK: 'LOOPBACK',
  /** Generic fallback when a job fails with no failure dependents or transport is exhausted. */
  JOB_FAILED_DEFAULT: 'JOB_FAILED_DEFAULT',
  /**
   * The stale job reaper: fails RUNNING jobs with no update past their
   * `api.jobReaper` threshold and revokes their job tokens. In-process, started by the built-in
   * cron row `stale-job-reaper` (seeded disabled); does nothing while `api.jobReaper.mode` is off.
   */
  REAP_STALE_JOBS: 'REAP_STALE_JOBS',
} as const;
