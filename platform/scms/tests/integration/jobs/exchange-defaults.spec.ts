/* eslint-disable import/no-extraneous-dependencies */
/**
 * The SCMS test server runs non-default token paths (the exchange on with the
 * test identity issuer, CONVERTER_TASK dispatched in `both` on scoped tokens), so the persona sweep
 * never sees the defaults a deployment starts from. This spec builds a config with the defaults
 * (`testConfig()`: no `api.platformIdentity`, no `api.machineTokenFormats`) and runs the real code
 * against the real test database:
 *
 * - the exchange route answers 404 with an empty body, for a listed worker's valid identity token
 *   and a job that even has stored grants, as before the route existed;
 * - every job type reads `bearer`, and a dispatch publishes `{ handshake }` only and writes no
 *   `token_details`.
 */
import { afterAll, describe, expect, test } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import {
  CORE_TOKEN_PROFILES,
  dispatchTokenAttributes,
  exchangeNonceHash,
  getPrismaClient,
  handleTokenExchange,
  tokenDispatchMode,
} from '@curvenote/scms-server';
import {
  TEST_IDENTITY_ISSUER,
  identity,
  testConfig,
  testExchangeNonce,
} from '@curvenote/scms-server/testing';

const created: string[] = [];
const defaults = testConfig();

async function newJob(jobType: string, status: JobStatus) {
  const prisma = await getPrismaClient();
  const date = '2026-01-01T00:00:00.000Z';
  const invoker = await prisma.user.findFirstOrThrow({ select: { id: true } });
  const job = await prisma.job.create({
    data: {
      id: uuidv7(),
      date_created: date,
      date_modified: date,
      job_type: jobType,
      status,
      payload: {},
      messages: [],
      invoked_by_id: invoker.id,
    },
  });
  created.push(job.id);
  return job;
}

afterAll(async () => {
  const prisma = await getPrismaClient();
  await prisma.job.deleteMany({ where: { id: { in: created } } });
});

describe('the token defaults a deployment starts from', () => {
  test('the default config has no platform identity and no format flags', () => {
    const api = defaults.api as unknown as Record<string, unknown>;
    expect(api.platformIdentity).toBeUndefined();
    expect(api.machineTokenFormats).toBeUndefined();
  });

  test('the exchange answers 404 with an empty body, even for a listed worker and a job with stored grants', async () => {
    const job = await newJob('CONVERTER_TASK', JobStatus.RUNNING);
    const prisma = await getPrismaClient();
    await prisma.job.update({
      where: { id: job.id },
      data: {
        token_details: {
          ver: 1,
          authorization_details: [{ type: 'job', id: job.id, actions: ['update'] }],
          nonce_sha256: exchangeNonceHash(testExchangeNonce(job.id)),
        },
      },
    });
    for (const authorization of [`Bearer ${await identity.token()}`, undefined]) {
      const response = await handleTokenExchange(
        new Request(`${TEST_IDENTITY_ISSUER.audience}/jobs/${job.id}/token/exchange`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authorization ? { Authorization: authorization } : {}),
          },
          body: JSON.stringify({ nonce: testExchangeNonce(job.id) }),
        }),
        job.id,
        { config: defaults, extensionJobs: [] },
      );
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('');
    }
  });

  test('every job type reads bearer', () => {
    for (const type of ['CONVERTER_TASK', 'CHECK', 'PUBLISH', 'TEST_WORKER']) {
      expect(tokenDispatchMode(defaults, type, [])).toBe('bearer');
    }
  });

  test('a dispatch publishes { handshake } only and writes no token_details', async () => {
    const job = await newJob('CONVERTER_TASK', JobStatus.QUEUED);
    let minted = 0;
    const attributes = await dispatchTokenAttributes({
      ctx: { $config: defaults } as any,
      extensionJobs: [],
      profile: CORE_TOKEN_PROFILES.CONVERTER_TASK,
      profileJob: { id: job.id, type: 'CONVERTER_TASK', invokedBy: job.invoked_by_id! },
      mintBearer: async () => {
        minted += 1;
        return 'the-legacy-bearer';
      },
    });
    expect(attributes).toEqual({ handshake: 'the-legacy-bearer' });
    expect(minted).toBe(1);
    const prisma = await getPrismaClient();
    const row = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(row.token_details).toBeNull();
  });
});
