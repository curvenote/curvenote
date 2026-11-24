/**
 * Flow 1, back to the defaults: the `legacy` server profile, where CONVERTER_TASK is on legacy
 * handshakes and dispatched with a bearer (the defaults a deployment starts from). New work gets
 * the legacy handshake and completes. Work dispatched before the switch (the consumer's flags as
 * they were then) is in flight: a job token is still accepted, a `both` message falls back to its
 * bearer when the exchange is refused, and an `exchange`-only message cannot run (by design:
 * backing a type out of exchange stops its exchange at once) and is ended by the reaper.
 *
 * Stubbed: what the converter service stubs. Needs pgmq (CI).
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, expect, test } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { MINUTE } from './harness/clock';
import { startConverterWorker, type ConverterWorker } from './harness/converter';
import { decodeJwt, jobRow } from './harness/jobs';
import { captureLogs, expectNoTokenInLogs, logMark } from './harness/logs';
import { useServerProfile } from './harness/profile';
import { startPubSubCapture, type PubSubCapture } from './harness/pubsub';
import { describeWithQueue, pauseServerDrain } from './harness/queue';
import {
  callsFor,
  cleanupJobsFor,
  describeCalls,
  dispatchConversion,
  newConversion,
  requestMark,
  runReaper,
} from './harness/stories';
import { createFlowUser, WORKS_EXPORT_ROLE, type FlowUser } from './harness/users';

let capture: PubSubCapture;
let worker: ConverterWorker;
let user: FlowUser;

beforeAll(async () => {
  await useServerProfile('legacy');
  captureLogs();
  await pauseServerDrain();
  capture = await startPubSubCapture();
  worker = await startConverterWorker();
  user = await createFlowUser({ roles: [WORKS_EXPORT_ROLE] });
});

afterAll(async () => {
  await worker?.stop();
  await capture?.close();
});

describeWithQueue('CONVERTER_TASK at the defaults (legacy server)', () => {
  test('new work: the consumer at the defaults publishes a legacy handshake, and the job completes', async () => {
    const mark = logMark();
    const conversion = await newConversion(user);
    const message = await dispatchConversion(capture, conversion.jobId, 'legacy');
    expect(decodeJwt(message.attributes.handshake).header.typ).not.toBe('scms-job+jwt');
    expect(message.attributes.tokenExchange).toBeUndefined();
    expect((await worker.deliver(message.envelope)).status).toBe(200);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
    expectNoTokenInLogs([message.attributes.handshake], mark);
  });

  test('in flight from before the switch, scoped bearer: the job token is still accepted, and the job completes', async () => {
    const conversion = await newConversion(user);
    const message = await dispatchConversion(capture, conversion.jobId, 'scoped');
    expect((await worker.deliver(message.envelope)).status).toBe(200);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
  });

  test('in flight, both: the exchange is refused now, the worker falls back to the message bearer, and the job completes', async () => {
    const conversion = await newConversion(user);
    const message = await dispatchConversion(capture, conversion.jobId, 'both');
    const from = requestMark();
    expect((await worker.deliver(message.envelope)).status).toBe(200);
    const calls = describeCalls(callsFor(conversion.jobId, from).calls);
    expect(calls[0]).toMatch(
      new RegExp(`^POST /v1/jobs/${conversion.jobId}/token/exchange 40[134]$`),
    );
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
  });

  test('in flight, exchange only: the exchange is refused, the worker acks without running, and the reaper ends the job', async () => {
    const conversion = await newConversion(user);
    const message = await dispatchConversion(capture, conversion.jobId, 'exchange');
    const answer = await worker.deliver(message.envelope);
    expect(answer.status).toBe(200);
    expect(answer.body?.errors?.[0]).toMatch(/token exchange refused \(40[134]\)/);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.RUNNING);
    await runReaper({ thresholdsMinutes: { CONVERTER_TASK: 15 }, clockOffsetMs: 20 * MINUTE });
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.FAILED);
    expect(await cleanupJobsFor(conversion.jobId)).toHaveLength(1);
  });
});
