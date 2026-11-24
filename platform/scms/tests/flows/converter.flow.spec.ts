/**
 * Flow 1: CONVERTER_TASK end to end, in each of its four credential modes, and its failure paths.
 *
 * A user (session token) creates a work through the API and asks for a PDF through the work page's
 * action, which enqueues the job on the real queue (pgmq). The real consumer (`drainOneJob` +
 * `processJobMessage`) runs the handler, which mints the worker's credential and publishes the
 * converter message; the exact message published is pushed to the real converter service
 * (task-converter: `withPubSubHandler`, `SCMSClient`), which reports RUNNING, stages and commits,
 * writes the PDF to the version's files and contents, and reports COMPLETED. Then the job is
 * COMPLETED in the database, the version has its file, the worker's token no longer moves the job,
 * and no token reached a log line.
 *
 * Modes (the in-process consumer's `machineTokenFormats.jobs.CONVERTER_TASK` and
 * `platformIdentity.dispatch.CONVERTER_TASK`; the server runs `mixed`, which accepts all four):
 * `legacy` handshake; `scoped` job token as the bearer; `both` (bearer and exchange); `exchange`
 * (no bearer: the worker exchanges its identity, from the stand-in metadata server, with the
 * dispatch nonce, on its allowed origin).
 *
 * Stubbed: the conversion and the storage bytes (tests/flows/harness/converter.ts), the metadata
 * server. Needs pgmq (CI).
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { processJobMessage } from '@curvenote/scms-server';
import { MINUTE } from './harness/clock';
import { startConverterWorker, STUB_CONTAINS, type ConverterWorker } from './harness/converter';
import { decodeJwt, jobRow, workVersionRow } from './harness/jobs';
import { captureLogs, expectNoTokenInLogs, logMark } from './harness/logs';
import { runOldConverterWorker } from './harness/oldClient';
import { useServerProfile, withApi } from './harness/profile';
import { startPubSubCapture, type Published, type PubSubCapture } from './harness/pubsub';
import {
  describeWithQueue,
  drainJob,
  expireLease,
  pauseServerDrain,
  queuedMessage,
  queuedMessages,
} from './harness/queue';
import {
  ALL_CONVERTER_MODES,
  CONVERTER_MODES,
  callsFor,
  cleanupJobsFor,
  describeCalls,
  dispatchConversion,
  newConversion,
  requestMark,
  runReaper,
  type ConverterMode,
} from './harness/stories';
import { api, createFlowUser, WORKS_EXPORT_ROLE, type FlowUser } from './harness/users';

let capture: PubSubCapture;
let worker: ConverterWorker;
let user: FlowUser;

beforeAll(async () => {
  await useServerProfile('mixed');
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

const JOB_TOKEN_TYP = 'scms-job+jwt';

/** The message's credential attributes, as each mode publishes them. */
function expectAttributesFor(mode: ConverterMode, message: Published) {
  const { handshake, tokenExchange, tokenExchangeNonce, jobUrl } = message.attributes;
  expect(jobUrl).toBe(`http://localhost:3032/v1/jobs/${message.jobId}`);
  if (mode === 'exchange') expect(handshake).toBeUndefined();
  else expect(handshake?.split('.')).toHaveLength(3);
  if (mode === 'legacy') expect(decodeJwt(handshake!).header.typ).not.toBe(JOB_TOKEN_TYP);
  if (mode === 'scoped' || mode === 'both') {
    expect(decodeJwt(handshake!).header.typ).toBe(JOB_TOKEN_TYP);
  }
  if (mode === 'both' || mode === 'exchange') {
    expect(tokenExchange).toBe('v1');
    expect(tokenExchangeNonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
  } else {
    expect(tokenExchange).toBeUndefined();
    expect(tokenExchangeNonce).toBeUndefined();
  }
}

/** The SCMS job tokens a worker used (not the Google identity token it sent to the exchange). */
function scmsTokens(tokens: string[]): string[] {
  return tokens.filter((t) => decodeJwt(t).claims.iss !== 'https://accounts.google.com');
}

async function patchJob(jobId: string, token: string) {
  return api(`jobs/${jobId}`, {
    method: 'PATCH',
    token,
    body: { status: 'RUNNING', message: 'replayed' },
  });
}

async function exportFiles(workVersionId: string) {
  const version = await workVersionRow(workVersionId);
  return Object.values(((version.metadata as any)?.files ?? {}) as Record<string, any>).filter(
    (f) => f.slot === 'export',
  );
}

describeWithQueue('CONVERTER_TASK, end to end, in each credential mode', () => {
  describe.each(ALL_CONVERTER_MODES)('%s', (mode) => {
    test('user → queue → consumer → converter service: COMPLETED, files written, token dead, nothing logged', async () => {
      const mark = logMark();
      const conversion = await newConversion(user);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.QUEUED);

      const message = await dispatchConversion(capture, conversion.jobId, mode);
      expectAttributesFor(mode, message);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.RUNNING);

      const from = requestMark();
      const answer = await worker.deliver(message.envelope);
      expect(answer.status).toBe(200);
      expect(answer.body?.errors).toBeUndefined();

      const job = await jobRow(conversion.jobId);
      expect(job.status, JSON.stringify(job.messages)).toBe(JobStatus.COMPLETED);
      expect(await exportFiles(conversion.workVersionId)).toHaveLength(1);
      expect((await workVersionRow(conversion.workVersionId)).contains).toContain(STUB_CONTAINS);

      const { calls, tokens } = callsFor(conversion.jobId, from);
      const paths = describeCalls(calls);
      if (mode === 'both' || mode === 'exchange') {
        expect(paths[0]).toBe(`POST /v1/jobs/${conversion.jobId}/token/exchange 200`);
      } else {
        expect(paths.some((p) => p.includes('/token/exchange'))).toBe(false);
      }
      expect(paths).toContain(`PATCH /v1/jobs/${conversion.jobId} 200`);

      // The token the worker held no longer moves the job: a job token is dead once its job is
      // final (401); a legacy handshake still verifies, and the job refuses it (400)
      for (const token of scmsTokens(tokens)) {
        const replay = await patchJob(conversion.jobId, token);
        const legacy = decodeJwt(token).header.typ !== JOB_TOKEN_TYP;
        expect(replay.status).toBe(legacy ? 400 : 401);
      }
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
      expectNoTokenInLogs([message.attributes.handshake, ...tokens, user.token], mark);
    });

    test('the worker crashes midway: the job stays RUNNING until the reaper fails it, revokes its token and enqueues the cleanup job', async () => {
      const mark = logMark();
      const conversion = await newConversion(user);
      const message = await dispatchConversion(capture, conversion.jobId, mode);
      const from = requestMark();
      let held: string | undefined;
      worker.behaviour.midway = async (ctx) => {
        held = ctx.client.currentToken();
        return 'crash';
      };
      worker.deliverAndForget(message.envelope);
      try {
        // The crashed worker reported RUNNING and then nothing more
        await expect
          .poll(() => callsFor(conversion.jobId, from).calls.length, { timeout: 15_000 })
          .toBeGreaterThan(0);
        await expect.poll(() => held, { timeout: 15_000 }).toBeTruthy();
      } finally {
        worker.behaviour.midway = undefined;
      }
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.RUNNING);
      const before = (await jobRow(conversion.jobId)).token_version;

      await runReaper({ thresholdsMinutes: { CONVERTER_TASK: 15 }, clockOffsetMs: 20 * MINUTE });

      const job = await jobRow(conversion.jobId);
      expect(job.status).toBe(JobStatus.FAILED);
      expect(job.token_version).toBe(before + 1);
      expect(await cleanupJobsFor(conversion.jobId)).toHaveLength(1);
      // The crashed worker's token is refused now (a job token: revoked; a handshake: final job)
      const replay = await patchJob(conversion.jobId, held!);
      expect(replay.status).toBe(mode === 'legacy' ? 400 : 401);
      expectNoTokenInLogs([message.attributes.handshake, held], mark);
    });

    test('Pub/Sub delivers the message twice at once: one conversion completes, the duplicate is refused once the job is final', async () => {
      const conversion = await newConversion(user);
      const message = await dispatchConversion(capture, conversion.jobId, mode);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let reachedGate = false;
      worker.behaviour.midway = async () => {
        reachedGate = true;
        worker.behaviour.midway = undefined;
        await gate;
      };
      const first = worker.deliver(message.envelope);
      await expect.poll(() => reachedGate, { timeout: 15_000 }).toBe(true);
      const second = await worker.deliver(message.envelope);
      expect(second.status).toBe(200);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
      release();
      const late = await first;
      // The first copy's next calls are refused (acked with the error, not retried)
      expect(late.status).toBe(200);
      expect(late.body?.errors?.[0]).toMatch(/\b(400|401)\b/);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
      expect(await exportFiles(conversion.workVersionId)).toHaveLength(1);
    });

    test('the message is delivered again after the job finished: refused, nothing changes', async () => {
      const conversion = await newConversion(user);
      const message = await dispatchConversion(capture, conversion.jobId, mode);
      expect((await worker.deliver(message.envelope)).status).toBe(200);
      const done = await jobRow(conversion.jobId);
      expect(done.status).toBe(JobStatus.COMPLETED);
      const version = await workVersionRow(conversion.workVersionId);

      const again = await worker.deliver(message.envelope);
      expect(again.status).toBe(200);
      expect(again.body?.errors?.[0]).toMatch(/\b(400|401)\b/);
      const after = await jobRow(conversion.jobId);
      expect(after.status).toBe(JobStatus.COMPLETED);
      expect(after.messages).toEqual(done.messages);
      expect((await workVersionRow(conversion.workVersionId)).metadata).toEqual(version.metadata);
    });

    test('the queue redelivers the job message (the ack was lost): the job is not dispatched twice', async () => {
      const conversion = await newConversion(user);
      // The consumer reads the message and runs the handler, then dies before its ack
      const row = await queuedMessage(conversion.jobId);
      await withApi(CONVERTER_MODES[mode], () =>
        processJobMessage(row.message, { deliveryCount: 1, messageId: String(row.msg_id) }),
      );
      expect(capture.forJob(conversion.jobId)).toHaveLength(1);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.RUNNING);
      // Its lease runs out and the queue delivers the same message again
      await expireLease(conversion.jobId);
      const { deliveries, error } = await withApi(CONVERTER_MODES[mode], () =>
        drainJob(conversion.jobId),
      );
      expect(error).toBeUndefined();
      const ours = deliveries.filter((d) => d.message.job_id === conversion.jobId);
      expect(ours.map((d) => d.message)).toEqual([row.message]);
      expect(capture.forJob(conversion.jobId)).toHaveLength(1);
      expect(await queuedMessages(conversion.jobId)).toHaveLength(0);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.RUNNING);
    });

    test('a long job: dispatched 55 minutes ago, the worker renews a job token near its expiry (never a handshake) and completes', async () => {
      const conversion = await newConversion(user);
      const message = await dispatchConversion(capture, conversion.jobId, mode, {
        clockOffsetMs: -55 * MINUTE,
      });
      const from = requestMark();
      const answer = await worker.deliver(message.envelope);
      expect(answer.status).toBe(200);
      expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
      const { calls, tokens } = callsFor(conversion.jobId, from);
      const renewals = calls.filter((c) => new URL(c.url).pathname.endsWith('/token'));
      if (mode === 'scoped') {
        // 5 minutes left of the dispatch's hour: renewed once, then the rest ran on the new token
        expect(renewals.map((r) => r.status)).toEqual([200]);
        expect(scmsTokens(tokens).length).toBeGreaterThan(1);
      } else {
        // A handshake is never renewed (it lives 4 hours); an exchanged token is minted when the
        // worker asks, so the dispatch's age does not matter
        expect(renewals).toHaveLength(0);
      }
    });
  });
});

describeWithQueue('CONVERTER_TASK: a worker on the old client against this server', () => {
  test('legacy: the old client (no renewal, no exchange) runs the job to COMPLETED with the message handshake', async () => {
    const conversion = await newConversion(user);
    const message = await dispatchConversion(capture, conversion.jobId, 'legacy');
    const { calls } = await runOldConverterWorker(message.envelope);
    expect(calls.map((c) => c.status)).toEqual([200, 200, 200, 200]);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
    expect(await exportFiles(conversion.workVersionId)).toHaveLength(1);
  });

  test('scoped bearer: the old client sends the job token as it would a handshake, and completes while it is fresh', async () => {
    const conversion = await newConversion(user);
    const message = await dispatchConversion(capture, conversion.jobId, 'scoped');
    const { calls } = await runOldConverterWorker(message.envelope);
    expect(calls.map((c) => c.status)).toEqual([200, 200, 200, 200]);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
  });

  test('exchange: the old client has no bearer to send, so it can do nothing (every call 401) and the job waits for the reaper', async () => {
    const conversion = await newConversion(user);
    const message = await dispatchConversion(capture, conversion.jobId, 'exchange');
    const { calls } = await runOldConverterWorker(message.envelope);
    expect(calls.map((c) => c.status)).toEqual([401, 401, 401, 401]);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.RUNNING);
    expect(await exportFiles(conversion.workVersionId)).toHaveLength(0);
  });
});

describeWithQueue('CONVERTER_TASK: back to the default for new work, with work in flight', () => {
  test.each(['scoped', 'both', 'exchange'] as ConverterMode[])(
    'a job dispatched %s still completes after the consumer goes back to legacy, and the next job gets a handshake',
    async (mode) => {
      const inFlight = await newConversion(user);
      const inFlightMessage = await dispatchConversion(capture, inFlight.jobId, mode);
      // The flag goes back to legacy (the consumer's default for the type)
      const next = await newConversion(user);
      const nextMessage = await dispatchConversion(capture, next.jobId, 'legacy');
      expectAttributesFor('legacy', nextMessage);

      expect((await worker.deliver(inFlightMessage.envelope)).status).toBe(200);
      expect((await worker.deliver(nextMessage.envelope)).status).toBe(200);
      expect((await jobRow(inFlight.jobId)).status).toBe(JobStatus.COMPLETED);
      expect((await jobRow(next.jobId)).status).toBe(JobStatus.COMPLETED);
    },
  );
});
