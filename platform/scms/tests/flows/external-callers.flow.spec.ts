/**
 * Flow 7: the SCMS's external callers.
 *
 * (a) The CLI path, as `curvenote submit` drives it over HTTP: a user API token is exchanged for a
 *     session at POST /v1/login, which creates a CLI_CHECK job (POST /v1/jobs), polls it, reports
 *     it RUNNING and COMPLETED, and opens /build/:jobId. The real CLI runs the same path nightly in
 *     the CLI smoke (scripts/cli-smoke.sh, tests/cli/smoke-cli-submit.ts); this flow
 *     drives the calls itself to check the credentials at each step, and what a worker's token
 *     may not do there.
 * (b) A third party replaying a worker token captured from another host: after the job ended, on
 *     another job, on user routes, and (while the job runs) outside its grants.
 * (c) A caller with only a job id: the renewal, exchange, job and status routes.
 * (d) Webhook-style callers: the submission status callback a worker calls, with each credential.
 *     The notify webhook flows (a provider's webhook through the real checks relay to a check
 *     run's notify hook, with the notify capability, the relay's signature and its run binding,
 *     replays, another run's capability and the old URL, on each server profile) drive an
 *     extension's notify hook, so they live in that extension's tests/e2e/flows, found by the
 *     suite's glob (vitest.config.flows.mjs).
 *
 * Real: the test server; for (b), a converter job run through the queue to the converter service.
 * Needs pgmq for (b) only; the rest runs anywhere.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { JobStatus, getLowLevelPrismaClient } from '@curvenote/scms-db';
import { createUserToken, getConfig } from '@curvenote/scms-server';
import { identity } from '@curvenote/scms-server/testing';
import { startConverterWorker, type ConverterWorker } from './harness/converter';
import { decodeJwt, jobRow } from './harness/jobs';
import { captureLogs, expectNoTokenInLogs, logMark } from './harness/logs';
import { useServerProfile } from './harness/profile';
import { startPubSubCapture, type PubSubCapture } from './harness/pubsub';
import { describeWithQueue, pauseServerDrain } from './harness/queue';
import { BASE_URL } from './harness/server.mjs';
import { callsFor, dispatchConversion, newConversion, requestMark } from './harness/stories';
import { api, createFlowUser, WORKS_EXPORT_ROLE, type FlowUser } from './harness/users';
import { seedJob } from '../e2e/helpers';

let user: FlowUser;
let other: FlowUser;

beforeAll(async () => {
  await useServerProfile('mixed');
  captureLogs();
  await pauseServerDrain();
  user = await createFlowUser({ roles: [WORKS_EXPORT_ROLE] });
  other = await createFlowUser({ roles: [WORKS_EXPORT_ROLE] });
});

/** The user's API token, as `curvenote token set` stores it: a UserToken row, signed. */
async function apiTokenFor(userId: string): Promise<string> {
  const prisma = await getLowLevelPrismaClient();
  const { api: config } = await getConfig();
  const row = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const tokenId = randomUUID();
  const now = new Date().toISOString();
  await prisma.userToken.create({
    data: {
      id: tokenId,
      date_created: now,
      date_modified: now,
      user_id: userId,
      description: 'flows CLI',
    } as any,
  });
  return createUserToken(
    row as any,
    tokenId,
    config.userTokenAudience,
    config.userTokenIssuer,
    'flows CLI',
    config.tokenConfigUrl,
    config.jwtSigningSecret,
  );
}

describe('(a) the CLI path: API token → session → CLI_CHECK job → poll → /build/:jobId', () => {
  test('the CLI creates, polls and completes its check job, and the build page shows it to its owner only', async () => {
    const mark = logMark();
    const apiToken = await apiTokenFor(user.id);
    const login = await fetch(`${BASE_URL}/v1/login`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiToken}` },
    });
    expect(login.status).toBe(200);
    const { session } = (await login.json()) as { session: string };
    expect(session).toBeTruthy();

    const created = await api('jobs', {
      token: session,
      body: {
        job_type: 'CLI_CHECK',
        payload: { site: 'science', key: randomUUID(), source: {} },
        results: { checks: {} },
      },
    });
    expect(created.status).toBe(201);
    const { id: jobId } = (await created.json()) as { id: string };
    expect((await jobRow(jobId)).invoked_by_id).toBe(user.id);

    const polled = await api(`jobs/${jobId}`, { token: session });
    expect(polled.status).toBe(200);
    expect(((await polled.json()) as any).status).toBe(JobStatus.QUEUED);
    for (const status of ['RUNNING', 'COMPLETED']) {
      const patch = await api(`jobs/${jobId}`, {
        method: 'PATCH',
        token: session,
        body: { status, message: `CLI ${status}`, results: { checks: { done: status } } },
      });
      expect(patch.status).toBe(200);
    }
    expect((await jobRow(jobId)).status).toBe(JobStatus.COMPLETED);

    const page = await fetch(`${BASE_URL}/build/${jobId}`, {
      headers: { Authorization: `Bearer ${session}` },
    });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('CLI COMPLETED');
    // Anyone else gets the status only
    const anonymous = await fetch(`${BASE_URL}/build/${jobId}`);
    expect(anonymous.status).toBe(200);
    expect(await anonymous.text()).not.toContain('CLI COMPLETED');
    const someoneElse = await api(`jobs/${jobId}`, { token: other.token });
    expect(someoneElse.status).toBe(403);
    expectNoTokenInLogs([apiToken, session], mark);
  });

  test('the API token itself is not a session: it is refused on the job routes', async () => {
    const apiToken = await apiTokenFor(user.id);
    const res = await api('jobs', {
      token: apiToken,
      body: { job_type: 'CLI_CHECK', payload: {}, results: {} },
    });
    expect(res.status).toBe(401);
  });
});

describeWithQueue('(b) a worker token replayed by a third party on another host', () => {
  let capture: PubSubCapture;
  let worker: ConverterWorker;

  beforeAll(async () => {
    capture = await startPubSubCapture();
    worker = await startConverterWorker();
  });

  afterAll(async () => {
    await worker?.stop();
    await capture?.close();
  });

  test('a job token captured from the converter: refused after the job, on another job, on user routes, and outside its grants while the job runs', async () => {
    const mark = logMark();
    const conversion = await newConversion(user);
    const running = await newConversion(user);
    const message = await dispatchConversion(capture, conversion.jobId, 'scoped');
    const otherMessage = await dispatchConversion(capture, running.jobId, 'scoped');
    const stolen = message.attributes.handshake;
    expect(decodeJwt(stolen).header.typ).toBe('scms-job+jwt');

    // While its job runs the token is a bearer: whoever holds it acts within its grants, no more
    const elsewhere = await api(`works/${running.workId}/versions/${running.workVersionId}/files`, {
      method: 'PATCH',
      token: stolen,
      body: { files: [] },
    });
    expect(elsewhere.status).toBe(403);
    expect(
      (
        await api(`jobs/${running.jobId}`, {
          method: 'PATCH',
          token: stolen,
          body: { status: 'FAILED' },
        })
      ).status,
    ).toBe(403);
    expect((await api('my/user', { token: stolen })).status).toBe(401);
    expect((await api('works', { token: stolen, body: { title: 'stolen' } })).status).toBe(401);
    expect((await api(`jobs/${conversion.jobId}`, { token: stolen })).status).toBe(401);

    // The job ends; the token is dead everywhere, renewal included
    const from = requestMark();
    expect((await worker.deliver(message.envelope)).status).toBe(200);
    expect((await jobRow(conversion.jobId)).status).toBe(JobStatus.COMPLETED);
    for (const token of [stolen, ...callsFor(conversion.jobId, from).tokens]) {
      expect((await api(`jobs/${conversion.jobId}/token`, { method: 'POST', token })).status).toBe(
        401,
      );
      expect(
        (
          await api(`jobs/${conversion.jobId}`, {
            method: 'PATCH',
            token,
            body: { status: 'RUNNING' },
          })
        ).status,
      ).toBe(401);
    }
    // The other job is untouched and still completes with its own token
    expect((await worker.deliver(otherMessage.envelope)).status).toBe(200);
    expect((await jobRow(running.jobId)).status).toBe(JobStatus.COMPLETED);
    expectNoTokenInLogs([stolen, otherMessage.attributes.handshake], mark);
  });
});

describe('(c) a caller with only a job id', () => {
  let jobId: string;

  beforeAll(async () => {
    // A converter job of the user's, QUEUED; only its id is known to the caller
    jobId = randomUUID();
    await seedJob(jobId, {
      job_type: 'CONVERTER_TASK',
      status: JobStatus.QUEUED,
      invoked_by_id: user.id,
    });
  });

  test('renewal without a token, with a session, with a Google identity token: 401', async () => {
    expect((await api(`jobs/${jobId}/token`, { method: 'POST' })).status).toBe(401);
    expect((await api(`jobs/${jobId}/token`, { method: 'POST', token: user.token })).status).toBe(
      401,
    );
    const google = await identity.token({ aud: `${BASE_URL}/v1` });
    expect((await api(`jobs/${jobId}/token`, { method: 'POST', token: google })).status).toBe(401);
  });

  test('exchange without an identity, with a session, and with a valid identity but no or a guessed nonce: 401', async () => {
    const exchange = (token?: string, body: unknown = {}) =>
      api(`jobs/${jobId}/token/exchange`, { method: 'POST', token, body });
    expect((await exchange()).status).toBe(401);
    expect((await exchange(user.token)).status).toBe(401);
    const google = await identity.token({ aud: `${BASE_URL}/v1` });
    expect((await exchange(google)).status).toBe(401);
    expect((await exchange(google, { nonce: 'A'.repeat(43) })).status).toBe(401);
  });

  test('the job route: anonymous 401, another user 403, its invoker may read it but not move it', async () => {
    expect((await api(`jobs/${jobId}`)).status).toBe(401);
    expect((await api(`jobs/${jobId}`, { token: other.token })).status).toBe(403);
    expect((await api(`jobs/${jobId}`, { token: user.token })).status).toBe(200);
    expect(
      (
        await api(`jobs/${jobId}`, {
          method: 'PATCH',
          token: user.token,
          body: { status: 'FAILED' },
        })
      ).status,
    ).toBe(403);
    expect((await jobRow(jobId)).status).toBe(JobStatus.QUEUED);
  });
});

describe('(d) webhook-style callers on this branch: the submission status callback', () => {
  test('without a token, and with a session of someone without the site role: refused', async () => {
    const prisma = await getLowLevelPrismaClient();
    const submission = await prisma.submission.findFirstOrThrow({
      where: { site: { name: 'science' } },
      select: { id: true },
    });
    const path = `sites/science/submissions/${submission.id}/status`;
    expect((await api(path, { method: 'PUT', body: { status: 'PUBLISHED' } })).status).toBe(401);
    const asUser = await api(path, {
      method: 'PUT',
      token: user.token,
      body: { status: 'PUBLISHED' },
    });
    // Refused without saying whether the submission exists to someone who may not see it
    expect([401, 403, 404]).toContain(asUser.status);
  });
});
