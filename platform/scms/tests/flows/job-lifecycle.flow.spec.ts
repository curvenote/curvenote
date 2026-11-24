/**
 * Flow 5: a job's lifecycle and revocation across components. The admin's redispatch (System ›
 * Jobs, `redispatch-queued-job`) bumps the job's `token_version` and queues a new message: the
 * worker holding the old dispatch's token is refused on its next call, and the redelivered message
 * runs the job. A system admin cancelling the job (PATCH /v1/jobs/:id; its invoker may not, unless
 * it is a CLI_CHECK) kills the worker's token. The
 * stale job reaper's revocation reaches a worker that is still alive: its next call and its renewal
 * are refused.
 *
 * Real: the app route and API on the test server, the queue and consumer, the converter service.
 * Stubbed: what the converter service stubs. Needs pgmq (CI).
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, expect, test } from 'vitest';
import { JobStatus, SystemRole, getLowLevelPrismaClient } from '@curvenote/scms-db';
import { MINUTE } from './harness/clock';
import { startConverterWorker, type ConverterWorker } from './harness/converter';
import { decodeJwt, jobRow } from './harness/jobs';
import { captureLogs, expectNoTokenInLogs, logMark } from './harness/logs';
import { useServerProfile } from './harness/profile';
import { startPubSubCapture, type PubSubCapture } from './harness/pubsub';
import { describeWithQueue, drainJob, pauseServerDrain, queuedMessages } from './harness/queue';
import {
  callsFor,
  cleanupJobsFor,
  dispatchConversion,
  newConversion,
  requestMark,
  runReaper,
  type ConverterMode,
} from './harness/stories';
import { api, appAction, createFlowUser, WORKS_EXPORT_ROLE, type FlowUser } from './harness/users';

let capture: PubSubCapture;
let worker: ConverterWorker;
let user: FlowUser;
let admin: FlowUser;

beforeAll(async () => {
  await useServerProfile('mixed');
  captureLogs();
  await pauseServerDrain();
  capture = await startPubSubCapture();
  worker = await startConverterWorker();
  user = await createFlowUser({ roles: [WORKS_EXPORT_ROLE] });
  admin = await createFlowUser({ role: SystemRole.ADMIN });
});

afterAll(async () => {
  await worker?.stop();
  await capture?.close();
});

/**
 * The handler published, then the consumer died before recording RUNNING: the row is QUEUED, and
 * was last touched three minutes ago (the redispatch needs two).
 */
async function leftQueued(jobId: string) {
  const prisma = await getLowLevelPrismaClient();
  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: JobStatus.QUEUED,
      date_modified: new Date(Date.now() - 3 * MINUTE).toISOString(),
    },
  });
}

async function redispatch(jobId: string) {
  const { status, text } = await appAction(
    '/app/system/jobs',
    { intent: 'redispatch-queued-job', jobId },
    admin.token,
  );
  expect(status, text.slice(0, 300)).toBe(200);
  expect(text).toContain('"ok",true');
}

describeWithQueue('admin redispatch revokes the earlier dispatch', () => {
  test.each(['scoped', 'exchange'] as ConverterMode[])(
    '%s: the old worker is refused on its next call; the redelivered message runs the job to COMPLETED',
    async (mode) => {
      const mark = logMark();
      const conversion = await newConversion(user);
      const first = await dispatchConversion(capture, conversion.jobId, mode);
      await leftQueued(conversion.jobId);
      const before = (await jobRow(conversion.jobId)).token_version;

      await redispatch(conversion.jobId);
      expect((await jobRow(conversion.jobId)).token_version).toBe(before + 1);
      expect(await queuedMessages(conversion.jobId)).toHaveLength(1);

      // The old dispatch's message reaches its worker only now
      const from = requestMark();
      const old = await worker.deliver(first.envelope);
      expect(old.status).toBe(200);
      expect(old.body?.errors?.[0]).toMatch(/\b401\b/);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.QUEUED);
      const oldCalls = callsFor(conversion.jobId, from);

      const second = await dispatchConversion(capture, conversion.jobId, mode);
      expect((await worker.deliver(second.envelope)).status).toBe(200);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
      expectNoTokenInLogs(
        [first.attributes.handshake, second.attributes.handshake, ...oldCalls.tokens],
        mark,
      );
    },
  );

  test('legacy: the bump does not reach a handshake; the old worker still moves the job, and the redelivered message then finds it RUNNING and does nothing', async () => {
    const conversion = await newConversion(user);
    const first = await dispatchConversion(capture, conversion.jobId, 'legacy');
    await leftQueued(conversion.jobId);
    await redispatch(conversion.jobId);
    expect((await worker.deliver(first.envelope)).status).toBe(200);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
    expect((await drainJob(conversion.jobId)).error).toBeUndefined();
    expect(capture.forJob(conversion.jobId)).toHaveLength(1);
  });
});

describeWithQueue('cancelling a job kills its token', () => {
  test.each(['legacy', 'scoped', 'exchange'] as ConverterMode[])(
    '%s: an admin cancels the job; the worker that gets the message afterwards changes nothing',
    async (mode) => {
      const conversion = await newConversion(user);
      const message = await dispatchConversion(capture, conversion.jobId, mode);
      const cancel = await api(`jobs/${conversion.jobId}`, {
        method: 'PATCH',
        token: admin.token,
        body: { status: 'CANCELLED', message: 'Cancelled by an admin' },
      });
      expect(cancel.status, await cancel.clone().text()).toBe(200);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.CANCELLED);

      const answer = await worker.deliver(message.envelope);
      expect(answer.status).toBe(200);
      expect(answer.body?.errors?.[0]).toMatch(mode === 'legacy' ? /\b400\b/ : /\b401\b/);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.CANCELLED);
      if (mode !== 'legacy') {
        // A job token for a cancelled job is refused everywhere, renewal included
        const renew = await api(`jobs/${conversion.jobId}/token`, {
          method: 'POST',
          token: message.attributes.handshake ?? 'none',
        });
        expect(renew.status).toBe(401);
      }
    },
  );
});

describeWithQueue('the reaper reaches a live worker', () => {
  test('scoped: a worker still converting when the reaper fails its job is refused on its next call and on renewal', async () => {
    const conversion = await newConversion(user);
    const message = await dispatchConversion(capture, conversion.jobId, 'scoped');
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let held: string | undefined;
    worker.behaviour.midway = async (ctx) => {
      held = ctx.client.currentToken();
      worker.behaviour.midway = undefined;
      await gate;
    };
    const delivery = worker.deliver(message.envelope);
    await expect.poll(() => held, { timeout: 15_000 }).toBeTruthy();
    expect(decodeJwt(held!).header.typ).toBe('scms-job+jwt');

    await runReaper({ thresholdsMinutes: { CONVERTER_TASK: 15 }, clockOffsetMs: 20 * MINUTE });
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.FAILED);
    expect(await cleanupJobsFor(conversion.jobId)).toHaveLength(1);
    const renew = await api(`jobs/${conversion.jobId}/token`, { method: 'POST', token: held });
    expect(renew.status).toBe(401);

    release();
    const late = await delivery;
    expect(late.status).toBe(200);
    expect(late.body?.errors?.[0]).toMatch(/\b401\b/);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.FAILED);
  });
});
