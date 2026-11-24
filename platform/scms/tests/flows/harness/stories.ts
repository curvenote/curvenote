/**
 * Steps several flows share, each as the real component does it: a user asking for a PDF through
 * the work page, the consumer dispatching a queued job in a given credential mode, the stale job
 * reaper started as its cron row starts it.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { getLowLevelPrismaClient } from '@curvenote/scms-db';
import { enqueueAndDispatchJob } from '@curvenote/scms-server';
import { atClockOffset } from './clock';
import { withApi } from './profile';
import { drainJob } from './queue';
import { requestMark, requestsSince, type RecordedRequest } from './network';
import type { Published, PubSubCapture } from './pubsub';
import { appAction, createWorkWithWordFile, type FlowUser } from './users';

export type ConverterMode = 'legacy' | 'scoped' | 'both' | 'exchange';

/** The in-process consumer's flags for each CONVERTER_TASK credential mode. */
export const CONVERTER_MODES: Record<ConverterMode, Record<string, string>> = {
  legacy: {
    'machineTokenFormats.jobs.CONVERTER_TASK': 'legacy',
    'platformIdentity.dispatch.CONVERTER_TASK': 'bearer',
  },
  scoped: {
    'machineTokenFormats.jobs.CONVERTER_TASK': 'scoped',
    'platformIdentity.dispatch.CONVERTER_TASK': 'bearer',
  },
  both: {
    'machineTokenFormats.jobs.CONVERTER_TASK': 'scoped',
    'platformIdentity.dispatch.CONVERTER_TASK': 'both',
  },
  exchange: {
    'machineTokenFormats.jobs.CONVERTER_TASK': 'scoped',
    'platformIdentity.dispatch.CONVERTER_TASK': 'exchange',
  },
};

export const ALL_CONVERTER_MODES = Object.keys(CONVERTER_MODES) as ConverterMode[];

/** The user asks for a PDF of a version: the work page's export action enqueues CONVERTER_TASK. */
export async function requestPdf(
  user: FlowUser,
  workId: string,
  workVersionId: string,
): Promise<string> {
  const { status, text } = await appAction(
    `/app/works/${workId}`,
    { intent: 'export-to-pdf', workVersionId },
    user.token,
  );
  expect(status, text.slice(0, 300)).toBe(200);
  const jobId = text.match(/"jobId","([0-9a-f-]{36})"/)?.[1];
  expect(jobId, text.slice(0, 300)).toBeTruthy();
  return jobId!;
}

export type Conversion = {
  jobId: string;
  workId: string;
  workVersionId: string;
  cdnKey: string;
};

/** A user's new work with a Word file, and the PDF they asked for (queued). */
export async function newConversion(user: FlowUser): Promise<Conversion> {
  const work = await createWorkWithWordFile(user);
  const jobId = await requestPdf(user, work.workId, work.workVersionId);
  return { jobId, ...work };
}

/**
 * The queue delivers the job's message to the consumer, whose flags are `mode`'s, with its clock
 * `clockOffsetMs` from now; returns the message the handler published for the worker.
 */
export async function dispatchConversion(
  capture: PubSubCapture,
  jobId: string,
  mode: ConverterMode,
  opts: { clockOffsetMs?: number } = {},
): Promise<Published> {
  const before = capture.forJob(jobId).length;
  const run = () => withApi(CONVERTER_MODES[mode], () => drainJob(jobId));
  const { error } = opts.clockOffsetMs ? await atClockOffset(opts.clockOffsetMs, run) : await run();
  expect(error).toBeUndefined();
  const published = capture.forJob(jobId);
  expect(published.length, 'one message published for the dispatch').toBe(before + 1);
  return published[published.length - 1];
}

/** The SCMS requests made for a job since `from`, and the distinct bearers they carried. */
export function callsFor(jobId: string, from: number) {
  const calls = requestsSince(from).filter((r) => r.url.includes(jobId));
  const tokens = [...new Set(calls.map((r) => r.bearer).filter((t): t is string => !!t))];
  return { calls, tokens };
}

export function describeCalls(calls: RecordedRequest[]): string[] {
  return calls.map((r) => `${r.method} ${new URL(r.url).pathname} ${r.status}`);
}

export { requestMark };

/**
 * The stale job reaper as its cron row starts it: a REAP_STALE_JOBS job enqueued as the service
 * account and drained by the consumer, with the reaper on (`thresholdsMinutes`) and the consumer's
 * clock `clockOffsetMs` ahead, so jobs idle that long look stale.
 */
export async function runReaper(opts: {
  thresholdsMinutes: Record<string, number>;
  clockOffsetMs: number;
}): Promise<string> {
  const jobId = randomUUID();
  await withApi(
    { 'jobReaper.mode': 'on', 'jobReaper.thresholdsMinutes': opts.thresholdsMinutes },
    () =>
      atClockOffset(opts.clockOffsetMs, async () => {
        await enqueueAndDispatchJob({ job_id: jobId, job_type: 'REAP_STALE_JOBS', payload: {} });
        const { error } = await drainJob(jobId);
        expect(error).toBeUndefined();
      }),
  );
  return jobId;
}

/** The JOB_FAILED_DEFAULT cleanup jobs enqueued for a failed job. */
export async function cleanupJobsFor(failedJobId: string) {
  const prisma = await getLowLevelPrismaClient();
  return prisma.job.findMany({
    where: {
      job_type: 'JOB_FAILED_DEFAULT',
      payload: { path: ['failed_job_id'], equals: failedJobId },
    },
  });
}
