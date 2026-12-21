/**
 * A legacy job handshake is a user-derived machine credential: minted for a job a user started,
 * it dies with the account. `verifyHandshakeToken` refuses it with 401 when the job's owner is
 * disabled, pending or waiting for approval, on every route and in every guard mode. A job
 * without an owner (or no job row at all) has no account to check, so its handshake verifies as
 * before.
 *
 * Regression tests: before the fix, a handshake minted while the owner was active
 * kept reading and updating the job after the account was disabled.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { Context } from './context.server.js';
import { fakePrisma, legacy, makeUser, testConfig, TEST_IDS } from '../testing/index.js';

const state = vi.hoisted(() => ({ prisma: undefined as unknown }));

vi.mock('./prisma.server.js', () => ({
  getPrismaClient: async () => state.prisma,
}));

function serviceAccount() {
  return makeUser({ id: TEST_IDS.serviceAccount, system_role: SystemRole.SERVICE });
}

function request() {
  return new Request('https://example.com/v1/jobs/job-1');
}

function jobRow(
  owner: { disabled?: boolean; pending?: boolean; ready_for_approval?: boolean } | null,
) {
  return { id: 'job-1', job_type: 'CLI_CHECK', invoked_by: owner };
}

async function verifyWith(opts: { jobs?: unknown[]; users?: unknown[] }) {
  state.prisma = fakePrisma({
    users: [serviceAccount(), ...(opts.users ?? [])] as never,
    jobs: (opts.jobs ?? []) as never,
  });
  const ctx = new Context(testConfig(), {} as any, {} as any, request());
  await ctx.verifyHandshakeToken(legacy.jobToken('job-1', 'CLI_CHECK'), {
    allowJobHandshake: true,
  });
  return ctx;
}

describe('verifyHandshakeToken owner activity', () => {
  test('verifies when the job owner is active', async () => {
    const owner = makeUser({ id: 'user-1' });
    const ctx = await verifyWith({
      jobs: [jobRow({ disabled: false, pending: false, ready_for_approval: false })],
      users: [owner],
    });
    expect(ctx.authorized.handshake).toBe(true);
  });

  test('verifies when the job has no owner', async () => {
    const ctx = await verifyWith({ jobs: [jobRow(null)] });
    expect(ctx.authorized.handshake).toBe(true);
  });

  test('verifies when no such job exists', async () => {
    const ctx = await verifyWith({ jobs: [] });
    expect(ctx.authorized.handshake).toBe(true);
  });

  test('401 when the job owner is disabled', async () => {
    await expect(verifyWith({ jobs: [jobRow({ disabled: true })] })).rejects.toMatchObject({
      status: 401,
    });
  });

  test('401 when the job owner is pending', async () => {
    await expect(verifyWith({ jobs: [jobRow({ pending: true })] })).rejects.toMatchObject({
      status: 401,
    });
  });

  test('401 when the job owner is waiting for approval', async () => {
    await expect(
      verifyWith({ jobs: [jobRow({ ready_for_approval: true })] }),
    ).rejects.toMatchObject({ status: 401 });
  });
});
