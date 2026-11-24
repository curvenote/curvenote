/**
 * Flow 2: the queue stamp, on the `new` server profile, where the server
 * writes a stamp into every queue message it enqueues (`queue: stamp`).
 *
 * A user's PDF request is enqueued by the server; the server's drain is paused (as an admin pauses
 * it) and the message sits in pgmq. The consumer (the real one, in the test process) reads it hours
 * later, with its clock moved, and the job still runs, through the converter service, to
 * COMPLETED. Beside it, a legacy message (a handshake, as a server on `queue: legacy` or one from
 * before the switch wrote it) still runs while its handshake is fresh, and fails permanently once
 * it is not: the case the stamp was made for. A message that comes back after its job finished is
 * skipped; a message with both fields is decided by its stamp; a stamp signed with another secret,
 * or copied from another job, fails the job permanently. No stamp or handshake reaches a log.
 *
 * Needs pgmq (CI). Stubbed: what the converter service stubs (tests/flows/harness/converter.ts).
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { JobStatus, Prisma, getLowLevelPrismaClient } from '@curvenote/scms-db';
import {
  createHandshakeToken,
  enqueueAndDispatchJob,
  getConfig,
  loadMachineTokenKeys,
  mintQueueStamp,
} from '@curvenote/scms-server';
import { HOUR, atClockOffset } from './harness/clock';
import { startConverterWorker, type ConverterWorker } from './harness/converter';
import { decodeJwt, jobRow } from './harness/jobs';
import { captureLogs, expectNoTokenInLogs, logMark } from './harness/logs';
import { useServerProfile, withApi } from './harness/profile';
import { startPubSubCapture, type PubSubCapture } from './harness/pubsub';
import {
  describeWithQueue,
  drainJob,
  pauseServerDrain,
  queuedMessage,
  queuedMessages,
  sendRaw,
} from './harness/queue';
import { cleanupJobsFor, newConversion } from './harness/stories';
import {
  createFlowUser,
  createWorkWithWordFile,
  WORKS_EXPORT_ROLE,
  type FlowUser,
} from './harness/users';

let capture: PubSubCapture;
let worker: ConverterWorker;
let user: FlowUser;
const seen: string[] = [];

beforeAll(async () => {
  await useServerProfile('new');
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

/** Replaces the job's queue message with `message`, as a writer with queue access could. */
async function replaceQueuedMessage(jobId: string, message: Record<string, unknown>) {
  const prisma = await getLowLevelPrismaClient();
  for (const row of await queuedMessages(jobId)) {
    await prisma.$queryRaw(Prisma.sql`SELECT pgmq.delete('job', ${row.msg_id}::bigint)`);
  }
  await sendRaw(message);
}

async function legacyHandshake(jobId: string, jobType: string, expSeconds?: number) {
  const { api } = await getConfig();
  return createHandshakeToken(
    jobId,
    jobType,
    api.handshakeIssuer,
    api.handshakeSigningSecret,
    expSeconds,
  );
}

/** A job the user asked for, its queue message as the server wrote it, and the worker's run. */
async function runToCompletion(jobId: string) {
  const published = capture.forJob(jobId);
  const message = published[published.length - 1];
  expect((await worker.deliver(message.envelope)).status).toBe(200);
  expect((await jobRow(jobId)).status).toBe(JobStatus.COMPLETED);
}

describeWithQueue('queue stamp: what the server writes and how long it lasts', () => {
  test('a stamped message delivered five hours after it was enqueued still runs the job to COMPLETED', async () => {
    const mark = logMark();
    const conversion = await newConversion(user);
    const { message } = await queuedMessage(conversion.jobId);
    expect(Object.keys(message).sort()).toEqual(['job_id', 'job_type', 'stamp']);
    seen.push(message.stamp!);
    expect(decodeJwt(message.stamp!).claims).not.toHaveProperty('exp');

    // The drain is paused; the consumer reads the message five hours later
    const { error } = await atClockOffset(5 * HOUR, () => drainJob(conversion.jobId));
    expect(error).toBeUndefined();
    expect(capture.forJob(conversion.jobId)).toHaveLength(1);
    await runToCompletion(conversion.jobId);
    expectNoTokenInLogs([message.stamp, ...seen], mark);
  });

  test('side by side: a legacy handshake message still runs while its handshake is fresh', async () => {
    const conversion = await newConversion(user);
    await replaceQueuedMessage(conversion.jobId, {
      job_id: conversion.jobId,
      job_type: 'CONVERTER_TASK',
      handshake: await legacyHandshake(conversion.jobId, 'CONVERTER_TASK'),
    });
    expect((await drainJob(conversion.jobId)).error).toBeUndefined();
    await runToCompletion(conversion.jobId);
  });

  test('The legacy half: the same message read five hours later fails the job permanently, with its cleanup job', async () => {
    const mark = logMark();
    const conversion = await newConversion(user);
    // The handshake the legacy writer mints: four hours
    const handshake = await legacyHandshake(conversion.jobId, 'CONVERTER_TASK');
    await replaceQueuedMessage(conversion.jobId, {
      job_id: conversion.jobId,
      job_type: 'CONVERTER_TASK',
      handshake,
    });
    expect((await atClockOffset(5 * HOUR, () => drainJob(conversion.jobId))).error).toBeUndefined();
    const job = await jobRow(conversion.jobId);
    expect(job.status).toBe(JobStatus.FAILED);
    expect(job.messages.join(' ')).toMatch(/handshake/i);
    expect(capture.forJob(conversion.jobId)).toHaveLength(0);
    expect(await cleanupJobsFor(conversion.jobId)).toHaveLength(1);
    expect(await queuedMessages(conversion.jobId)).toHaveLength(0);
    expectNoTokenInLogs([handshake], mark);
  });

  test('a stamped message that comes back after its job finished is skipped: nothing runs, nothing is published', async () => {
    const conversion = await newConversion(user);
    const { message } = await queuedMessage(conversion.jobId);
    expect((await drainJob(conversion.jobId)).error).toBeUndefined();
    await runToCompletion(conversion.jobId);
    const done = await jobRow(conversion.jobId);

    await sendRaw(message as unknown as Record<string, unknown>);
    expect((await drainJob(conversion.jobId)).error).toBeUndefined();
    const after = await jobRow(conversion.jobId);
    expect(after.status).toBe(JobStatus.COMPLETED);
    expect(after.messages).toEqual(done.messages);
    expect(capture.forJob(conversion.jobId)).toHaveLength(1);
  });
});

describeWithQueue('queue stamp: messages that must not run', () => {
  test('a message with both fields is decided by its stamp: a valid stamp and a garbage handshake runs', async () => {
    const conversion = await newConversion(user);
    const { message } = await queuedMessage(conversion.jobId);
    await replaceQueuedMessage(conversion.jobId, { ...message, handshake: 'not.a.handshake' });
    expect((await drainJob(conversion.jobId)).error).toBeUndefined();
    await runToCompletion(conversion.jobId);
  });

  test('a message with both fields is decided by its stamp: a forged stamp and a valid handshake fails permanently', async () => {
    const conversion = await newConversion(user);
    const config = await getConfig();
    const keys = (await loadMachineTokenKeys(config))!;
    const forged = await mintQueueStamp(
      { id: conversion.jobId, type: 'CONVERTER_TASK' },
      {
        ...keys,
        queueStampKey: new TextEncoder().encode('an-old-or-guessed-queue-stamp-secret-0000'),
      },
    );
    await replaceQueuedMessage(conversion.jobId, {
      job_id: conversion.jobId,
      job_type: 'CONVERTER_TASK',
      stamp: forged.token,
      handshake: await legacyHandshake(conversion.jobId, 'CONVERTER_TASK'),
    });
    expect((await drainJob(conversion.jobId)).error).toBeUndefined();
    const job = await jobRow(conversion.jobId);
    expect(job.status).toBe(JobStatus.FAILED);
    expect(job.messages.join(' ')).toMatch(/queue stamp/i);
    expect(capture.forJob(conversion.jobId)).toHaveLength(0);
  });

  test('a stamp signed with an old secret fails the job permanently (no retry), with its cleanup job', async () => {
    const mark = logMark();
    const conversion = await newConversion(user);
    const keys = (await loadMachineTokenKeys(await getConfig()))!;
    const old = await mintQueueStamp(
      { id: conversion.jobId, type: 'CONVERTER_TASK' },
      {
        ...keys,
        queueStampKey: new TextEncoder().encode('the-queue-stamp-secret-before-rotation-00'),
      },
    );
    await replaceQueuedMessage(conversion.jobId, {
      job_id: conversion.jobId,
      job_type: 'CONVERTER_TASK',
      stamp: old.token,
    });
    const { deliveries, error } = await drainJob(conversion.jobId);
    expect(error).toBeUndefined();
    expect(deliveries.filter((d) => d.message.job_id === conversion.jobId)).toHaveLength(1);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.FAILED);
    expect(await cleanupJobsFor(conversion.jobId)).toHaveLength(1);
    expect(await queuedMessages(conversion.jobId)).toHaveLength(0);
    expectNoTokenInLogs([old.token], mark);
  });

  test("a stamp copied from another job's message fails the job it is put on", async () => {
    const donor = await newConversion(user);
    const target = await newConversion(user);
    const { message: donorMessage } = await queuedMessage(donor.jobId);
    await replaceQueuedMessage(target.jobId, {
      job_id: target.jobId,
      job_type: 'CONVERTER_TASK',
      stamp: donorMessage.stamp,
    });
    expect((await drainJob(target.jobId)).error).toBeUndefined();
    expect((await jobRow(target.jobId)).status).toBe(JobStatus.FAILED);
    expect(capture.forJob(target.jobId)).toHaveLength(0);
    // The donor's own message still runs
    expect((await drainJob(donor.jobId)).error).toBeUndefined();
    await runToCompletion(donor.jobId);
  });
});

describeWithQueue(
  'queue stamp: back to legacy for new work, with stamped messages in flight',
  () => {
    test('a writer back on queue: legacy writes a handshake; the stamped message already queued still runs', async () => {
      const inFlight = await newConversion(user);
      expect((await queuedMessage(inFlight.jobId)).message.stamp).toBeTruthy();
      // A server-side creator on the default (legacy) writes the next job's message
      const jobId = randomUUID();
      const version = await createWorkWithWordFile(user);
      await withApi({ 'machineTokenFormats.queue': 'legacy' }, () =>
        enqueueAndDispatchJob({
          job_id: jobId,
          job_type: 'CONVERTER_TASK',
          payload: {
            work_version_id: version.workVersionId,
            target: 'pdf',
            conversion_type: 'docx-pd-curvenote-pdf',
          },
          invoked_by_id: user.id,
        }),
      );
      const { message } = await queuedMessage(jobId);
      expect(Object.keys(message).sort()).toEqual(['handshake', 'job_id', 'job_type']);

      for (const id of [inFlight.jobId, jobId]) {
        expect((await drainJob(id)).error).toBeUndefined();
        await runToCompletion(id);
      }
    });
  },
);
