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
  PEER_SUBMIT: 'PEER_SUBMIT',
  PEER_FETCH_FILES: 'PEER_FETCH_FILES',
  PEER_STATUS: 'PEER_STATUS',
  PEER_DELIVER: 'PEER_DELIVER',
  /**
   * Fetches what doi.org says about DOIs we don't host into the link metadata cache (`links` in
   * scms-server). In-process; queued by register-works for the DOIs in its edges, and by an API
   * response that couldn't wait for one. Not creatable over POST /v1/jobs.
   */
  FETCH_LINK_METADATA: 'FETCH_LINK_METADATA',
} as const;
