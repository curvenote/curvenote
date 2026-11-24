import { checkCLIHandler, checkHandler } from './check.server.js';
import { converterTaskHandler } from './converter-task.server.js';

export { converterProfileJob } from './converter-task.server.js';
import { jobFailedDefaultHandler } from './job-failed-default.server.js';
import { loopbackHandler } from './loopback.server.js';
import { publishHandler } from './publish.server.js';
import { reapStaleJobsHandler } from './reap-stale-jobs.server.js';
import { unpublishHandler } from './unpublish.server.js';
import type { Context } from '../../context.server.js';
import type { CreateJob, JobRegistration } from '@curvenote/scms-core';
import type { StorageBackend } from '../../storage/index.js';
import { KnownJobTypes } from '@curvenote/scms-core/server';

export type JobHandler = (
  ctx: Context,
  data: CreateJob,
  storageBackend?: StorageBackend,
) => Promise<any>;

export const coreHandlers: Record<string, JobHandler> = {
  [KnownJobTypes.CHECK]: checkHandler,
  [KnownJobTypes.CLI_CHECK]: checkCLIHandler,
  [KnownJobTypes.PUBLISH]: publishHandler,
  [KnownJobTypes.UNPUBLISH]: unpublishHandler,
  [KnownJobTypes.CONVERTER_TASK]: converterTaskHandler,
  [KnownJobTypes.LOOPBACK]: loopbackHandler,
  [KnownJobTypes.JOB_FAILED_DEFAULT]: jobFailedDefaultHandler,
  [KnownJobTypes.REAP_STALE_JOBS]: reapStaleJobsHandler,
};

export function getHandlers(extensionJobs: JobRegistration[]): Record<string, JobHandler> {
  const handlers = { ...coreHandlers };
  for (const job of extensionJobs) {
    handlers[job.jobType] = job.handler;
  }
  return handlers;
}

export * from './db.server.js';
