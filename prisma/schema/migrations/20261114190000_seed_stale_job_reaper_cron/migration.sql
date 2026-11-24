-- Built-in cron row for the stale job reaper. Disabled: enabling it in
-- System > Cron sets next_run_at. The REAP_STALE_JOBS handler also does nothing while
-- api.jobReaper.mode is off. Idempotent: the row is inserted only when no row has its name.
-- lock_timeout makes the deploy fail fast instead of queueing behind a long transaction.
SET lock_timeout = '5s';

INSERT INTO "CronJob" (
  id,
  name,
  description,
  schedule,
  timezone,
  enabled,
  target_type,
  target_url,
  http_method,
  target_auth,
  target_scope,
  payload,
  job_type,
  job_payload,
  next_run_at,
  date_created,
  date_modified
)
SELECT
  'builtin-stale-job-reaper',
  'stale-job-reaper',
  'Fail RUNNING jobs with no update past their api.jobReaper threshold (REAP_STALE_JOBS)',
  '*/15 * * * *',
  'UTC',
  false,
  'JOB'::"CronJobTargetType",
  NULL,
  'POST',
  'NONE'::"CronJobTargetAuth",
  NULL,
  NULL,
  'REAP_STALE_JOBS',
  '{}'::jsonb,
  NULL,
  to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
WHERE NOT EXISTS (SELECT 1 FROM "CronJob" WHERE name = 'stale-job-reaper');

RESET lock_timeout;
