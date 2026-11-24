/**
 * Contract: the converter worker's real Pub/Sub wrapper and client, from scms-tasks,
 * against the real exchange (`POST /v1/jobs/:jobId/token/exchange`) and the real
 * `PATCH /v1/jobs/:jobId` of a running test server. Needs Postgres and the test server: run with
 * `bun run test:e2e:contracts`.
 *
 * The job is dispatched for exchange with the real `dispatchTokenAttributes` (the test config, with
 * CONVERTER_TASK on scoped tokens and dispatched in `exchange` mode): it checks the invoker may
 * delegate the converter profile and writes `Job.token_details` to the database. The worker gets a
 * Google-shaped identity token from a fake metadata source, signed by the test identity issuer the
 * test server trusts (`api.platformIdentity.testJwks`), for the audience it derives from its job
 * URL, exchanges it, and PATCHes its job with the exchanged token.
 *
 * The worker is configured with the test server as its one SCMS origin (`scmsOrigins`), and the
 * dispatch's nonce (`tokenExchangeNonce`, stored hashed in `token_details`) travels in the message
 * and in the exchange body. A message without it, or a `statusUrl` on another origin, gets nothing.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { JobStatus, getLowLevelPrismaClient } from '@curvenote/scms-db';
import {
  CORE_TOKEN_PROFILES,
  converterProfileJob,
  createHandshakeToken,
  dispatchTokenAttributes,
} from '@curvenote/scms-server';
import { identity } from '@curvenote/scms-server/testing';
import {
  TokenExchangeRefused,
  exchangeForJobToken,
  withPubSubHandler,
  type HandlerContext,
} from '../../../../../packages/scms-tasks/src/index.js';
import { loadTestConfig } from '../helpers';
import {
  BASE_URL,
  claimsOf,
  cleanupContractJobs,
  fakeExpressResponse,
  jobStatus,
  jobUrl,
  scmsClient,
  seedContractJob,
  type ContractFixture,
} from './harness';

let fixture: ContractFixture;
let config: AppConfig;
/** Each dispatched job's nonce, as its message carries it. */
const nonces = new Map<string, string>();
/** The worker serves the test server only. */
const SCMS_ORIGINS = [BASE_URL];

/** The worker's metadata server, faked: a test-issuer identity token for the audience asked for. */
const metadata = async (audience: string) => identity.token({ aud: audience });

async function dispatchForExchange(jobId: string) {
  const prisma = await getLowLevelPrismaClient();
  const row = await prisma.job.findUniqueOrThrow({
    where: { id: jobId },
    select: { id: true, invoked_by_id: true },
  });
  const link = await prisma.linkedJob.findFirstOrThrow({
    where: { job_id: jobId },
    select: { work_version: { select: { id: true, work_id: true, cdn: true, cdn_key: true } } },
  });
  const attributes = await dispatchTokenAttributes({
    ctx: { $config: config } as any,
    profile: CORE_TOKEN_PROFILES.CONVERTER_TASK,
    profileJob: converterProfileJob(row, link.work_version),
    mintBearer: async () => {
      throw new Error('exchange mode mints no bearer');
    },
  });
  if (attributes.tokenExchangeNonce) nonces.set(jobId, attributes.tokenExchangeNonce);
  return attributes;
}

/** The exchange as the worker makes it, with the job's dispatch nonce. */
function exchangeFor(jobId: string, identitySource = metadata) {
  return exchangeForJobToken(jobUrl(jobId), identitySource, { nonce: nonces.get(jobId) });
}

/** A Pub/Sub push request as the converter's subscription delivers it. */
function pushRequest(jobId: string, attributes: Record<string, string>) {
  return {
    body: {
      subscription: 'projects/p/subscriptions/contract',
      message: {
        messageId: `contract-${jobId}`,
        attributes: {
          jobUrl: jobUrl(jobId),
          userId: fixture.invokedBy,
          statusUrl: `${jobUrl(jobId)}`,
          ...(nonces.has(jobId) ? { tokenExchangeNonce: nonces.get(jobId)! } : {}),
          ...attributes,
        },
        data: Buffer.from(JSON.stringify({ taskId: jobId }), 'utf-8').toString('base64'),
      },
    },
  } as any;
}

beforeAll(async () => {
  const base = (await loadTestConfig()).fullConfig as any;
  config = {
    ...base,
    api: {
      ...base.api,
      machineTokenFormats: {
        ...base.api.machineTokenFormats,
        jobs: { ...base.api.machineTokenFormats?.jobs, CONVERTER_TASK: 'scoped' },
      },
      platformIdentity: { ...base.api.platformIdentity, dispatch: { CONVERTER_TASK: 'exchange' } },
    },
  } as AppConfig;
  fixture = await seedContractJob({
    type: 'CONVERTER_TASK',
    status: JobStatus.RUNNING,
    ownWork: true,
  });
});

afterAll(async () => {
  await cleanupContractJobs();
});

describe('token exchange contract: the converter worker exchanges and PATCHes', () => {
  test('the dispatch publishes tokenExchange only and stores the grants on the job', async () => {
    const attributes = await dispatchForExchange(fixture.jobId);
    expect(attributes).toEqual({ tokenExchange: 'v1', tokenExchangeNonce: expect.any(String) });
    await dispatchForExchange(fixture.otherJobId);
    const prisma = await getLowLevelPrismaClient();
    const row = await prisma.job.findUniqueOrThrow({
      where: { id: fixture.jobId },
      select: { token_details: true, token_version: true },
    });
    expect(row.token_details).toMatchObject({
      ver: row.token_version,
      nonce_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    // The job keeps only the nonce's hash
    expect(JSON.stringify(row.token_details)).not.toContain(attributes.tokenExchangeNonce);
  });

  test('without the dispatch nonce, or with another job’s, the exchange is refused (401)', async () => {
    for (const nonce of [undefined, nonces.get(fixture.otherJobId)]) {
      const thrown = await exchangeForJobToken(jobUrl(fixture.jobId), metadata, { nonce }).catch(
        (e) => e,
      );
      expect(thrown).toBeInstanceOf(TokenExchangeRefused);
      expect((thrown as TokenExchangeRefused).status).toBe(401);
    }
  });

  test('a worker with no SCMS origins configured acks an exchange message and exchanges nothing', async () => {
    let ran = false;
    const handle = withPubSubHandler(
      async () => {
        ran = true;
      },
      { identityTokenSource: metadata },
    );
    const res = fakeExpressResponse();
    await handle(pushRequest(fixture.jobId, { tokenExchange: 'v1' }), res as any);
    expect(res.statusCode).toBe(200);
    expect(ran).toBe(false);
    expect(await jobStatus(fixture.jobId)).toBe(JobStatus.RUNNING);
  });

  test("the converter's real client exchanges and PATCHes its job (200)", async () => {
    let seen: HandlerContext | undefined;
    const handle = withPubSubHandler(
      async (ctx) => {
        seen = ctx;
        await ctx.client.jobs.completed(ctx.res, 'converted', { ok: true });
      },
      { identityTokenSource: metadata, scmsOrigins: SCMS_ORIGINS },
    );
    const res = fakeExpressResponse();
    await handle(pushRequest(fixture.jobId, { tokenExchange: 'v1' }), res as any);
    expect(seen).toBeDefined();
    const token = seen!.attributes.handshake;
    const header = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));
    expect(header.typ).toBe('scms-job+jwt');
    expect(claimsOf(token).act.sub).toBe(`job:${fixture.jobId}`);
    expect(res.body).toBeUndefined();
    expect(await jobStatus(fixture.jobId)).toBe(JobStatus.COMPLETED);
  });

  test('a statusUrl on another origin never receives the exchanged token; the job is still failed at the SCMS', async () => {
    const victim = await seedContractJob({
      type: 'CONVERTER_TASK',
      status: JobStatus.RUNNING,
      ownWork: true,
    });
    await dispatchForExchange(victim.jobId);
    const captured: { method?: string; authorization?: string }[] = [];
    const capture = http.createServer((req, res) => {
      captured.push({ method: req.method, authorization: req.headers.authorization });
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
    });
    await new Promise<void>((resolve) => capture.listen(0, '127.0.0.1', resolve));
    const { port } = capture.address() as { port: number };
    try {
      const handle = withPubSubHandler(
        async () => {
          throw new Error('make the handler fail so onFailure runs');
        },
        {
          identityTokenSource: metadata,
          scmsOrigins: SCMS_ORIGINS,
          onFailure: async (client, failureState, userId, res) =>
            client.submissions.putStatus(failureState, userId, res),
        },
      );
      const res = fakeExpressResponse();
      await handle(
        pushRequest(victim.jobId, {
          tokenExchange: 'v1',
          statusUrl: `http://127.0.0.1:${port}/attacker/status`,
          failureState: 'FAILED',
        }),
        res as any,
      );
      expect(captured).toEqual([]);
      expect(await jobStatus(victim.jobId)).toBe(JobStatus.FAILED);
    } finally {
      await new Promise((resolve) => capture.close(resolve));
    }
  });

  test('the exchanged token cannot PATCH another job (403)', async () => {
    const { token } = await exchangeFor(fixture.otherJobId);
    const res = fakeExpressResponse();
    await scmsClient(token, fixture, fixture.jobId).jobs.running(res as any, 'not mine');
    expect(res.body?.errors?.[0]).toMatch(/403/);
    expect(await jobStatus(fixture.otherJobId)).toBe(JobStatus.RUNNING);
  });

  test('a finished job cannot be exchanged for (401, refused: the worker acks)', async () => {
    const thrown = await exchangeFor(fixture.jobId).catch((e) => e);
    expect(thrown).toBeInstanceOf(TokenExchangeRefused);
    expect((thrown as TokenExchangeRefused).status).toBe(401);
    const res = fakeExpressResponse();
    const handle = withPubSubHandler(async () => undefined, {
      identityTokenSource: metadata,
      scmsOrigins: SCMS_ORIGINS,
    });
    await handle(pushRequest(fixture.jobId, { tokenExchange: 'v1' }), res as any);
    expect(res.statusCode).toBe(200);
  });

  test('after the job is reaped (token_version bumped), the old exchanged token is refused (401) and so is a new exchange', async () => {
    const { token } = await exchangeFor(fixture.otherJobId);
    const prisma = await getLowLevelPrismaClient();
    // As the reaper's one conditional write does
    await prisma.job.update({
      where: { id: fixture.otherJobId },
      data: { status: JobStatus.FAILED, token_version: { increment: 1 } },
    });
    const response = await fetch(jobUrl(fixture.otherJobId), {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: JobStatus.RUNNING }),
    });
    expect(response.status).toBe(401);
    const thrown = await exchangeFor(fixture.otherJobId).catch((e) => e);
    expect((thrown as TokenExchangeRefused).status).toBe(401);
  });

  test('an identity for another audience is refused (401)', async () => {
    const wrong = async () => identity.token({ aud: 'https://worker-push.a.run.app' });
    const thrown = await exchangeFor(fixture.otherJobId, wrong).catch((e) => e);
    expect((thrown as TokenExchangeRefused).status).toBe(401);
  });

  test('both mode: with no stored grants (and no nonce) the exchange is refused and the message token is used', async () => {
    const both = await seedContractJob({ type: 'CONVERTER_TASK', status: JobStatus.RUNNING });
    const { api } = config as any;
    const handshake = createHandshakeToken(
      both.jobId,
      'CONVERTER_TASK',
      api.handshakeIssuer,
      api.handshakeSigningSecret,
    );
    let seen: HandlerContext | undefined;
    const handle = withPubSubHandler(
      async (ctx) => {
        seen = ctx;
        await ctx.client.jobs.completed(ctx.res, 'converted', { ok: true });
      },
      { identityTokenSource: metadata, scmsOrigins: SCMS_ORIGINS },
    );
    const res = fakeExpressResponse();
    await handle(
      {
        body: {
          message: {
            messageId: 'contract-both',
            attributes: {
              jobUrl: jobUrl(both.jobId),
              userId: both.invokedBy,
              tokenExchange: 'v1',
              handshake,
            },
            data: Buffer.from('{}').toString('base64'),
          },
        },
      } as any,
      res as any,
    );
    expect(seen?.attributes.handshake).toBe(handshake);
    expect(await jobStatus(both.jobId)).toBe(JobStatus.COMPLETED);
  });
});
