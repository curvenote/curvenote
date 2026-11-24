/* eslint-disable import/no-extraneous-dependencies */
/**
 * Against the real test database (runs in `E2E · scms` after `prisma migrate deploy`):
 * `Job.token_details` exists (nullable JSONB, null on a new row), and `handleTokenExchange` with
 * its default job lookup reads it back and mints a job token the database-backed verifier accepts,
 * touching the RUNNING job. The identity token is from the test issuer, verified with the test
 * keys. The job's type is dispatched in `exchange` on scoped job tokens, and the stored details
 * hold the hash of the dispatch nonce the body sends.
 */
import { afterAll, describe, expect, test } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import {
  CORE_TOKEN_PROFILES,
  dbJobTokenLookup,
  exchangeNonceHash,
  getPrismaClient,
  handleTokenExchange,
  loadMachineTokenKeys,
} from '@curvenote/scms-server';
import {
  TEST_IDENTITY_ISSUER,
  identity,
  identityConfig,
  testConfig,
  testExchangeNonce,
  verifyJobToken,
} from '@curvenote/scms-server/testing';

const created: string[] = [];
const config = testConfig({
  api: {
    platformIdentity: identityConfig({ dispatch: { CONVERTER_TASK: 'exchange' } }),
    machineTokenFormats: { jobs: { CONVERTER_TASK: 'scoped' } },
  } as any,
});

async function newJob(status: JobStatus) {
  const prisma = await getPrismaClient();
  const date = '2026-01-01T00:00:00.000Z';
  const invoker = await prisma.user.findFirstOrThrow({ select: { id: true } });
  const job = await prisma.job.create({
    data: {
      id: uuidv7(),
      date_created: date,
      date_modified: date,
      job_type: 'CONVERTER_TASK',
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

describe('Job.token_details and the exchange', () => {
  test('a new job row has token_details null', async () => {
    const job = await newJob(JobStatus.QUEUED);
    expect(job.token_details).toBeNull();
  });

  test('the default lookup reads token_details; the minted token verifies; the RUNNING job is touched', async () => {
    const job = await newJob(JobStatus.RUNNING);
    const details = CORE_TOKEN_PROFILES.CONVERTER_TASK.details({
      id: job.id,
      type: 'CONVERTER_TASK',
      invokedBy: job.invoked_by_id!,
    });
    const prisma = await getPrismaClient();
    await prisma.job.update({
      where: { id: job.id },
      data: {
        token_details: {
          ver: 1,
          authorization_details: details,
          nonce_sha256: exchangeNonceHash(testExchangeNonce(job.id)),
        },
      },
    });

    const exchangeRequest = (nonce?: string) =>
      new Request(`${TEST_IDENTITY_ISSUER.audience}/jobs/${job.id}/token/exchange`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${identityToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(nonce ? { nonce } : {}),
      });
    const identityToken = await identity.token();
    // Without the dispatch nonce, refused
    expect(
      (await handleTokenExchange(exchangeRequest(), job.id, { config, extensionJobs: [] })).status,
    ).toBe(401);

    const response = await handleTokenExchange(exchangeRequest(testExchangeNonce(job.id)), job.id, {
      config,
      extensionJobs: [],
    });
    expect(response.status).toBe(200);
    const { access_token } = (await response.json()) as { access_token: string };
    const keys = await loadMachineTokenKeys(config);
    const verified = await verifyJobToken(access_token, keys!, { jobs: dbJobTokenLookup() });
    expect(verified.ok).toBe(true);
    if (verified.ok) expect(verified.claims.authorization_details).toEqual(details);

    const after = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.date_modified).not.toBe('2026-01-01T00:00:00.000Z');
  });
});
