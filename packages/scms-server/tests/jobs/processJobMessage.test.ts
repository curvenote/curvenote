/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import type { runHandler as RunHandler } from '../../src/backend/jobs/run/runHandler.server.js';
import { JobStatus } from '@curvenote/scms-db';
import {
  TEST_SECRETS,
  legacy,
  machine,
  serializeArgs,
  testConfig,
} from '../../src/testing/index.js';

const mockVerifyHandshakeToken = vi.fn();
const mockRunHandler = vi.fn();
const mockHandleTransportFailure = vi.fn();
const mockFindUnique = vi.fn();
const mockLoopbackHandler = vi.fn();
const state = vi.hoisted(() => ({ config: undefined as any }));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));

vi.mock('../../src/backend/sign.handshake.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  verifyHandshakeToken: (...args: unknown[]) => mockVerifyHandshakeToken(...args),
}));

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    job: {
      findUnique: mockFindUnique,
    },
  })),
}));

vi.mock('../../src/backend/jobs/run/runHandler.server.js', () => ({
  runHandler: (...args: unknown[]) => mockRunHandler(...args),
}));

vi.mock('../../src/backend/jobs/run/handleTransportFailure.server.js', () => ({
  handleTransportFailure: (...args: unknown[]) => mockHandleTransportFailure(...args),
}));

vi.mock('../../src/backend/jobs/handlers/loopback.server.js', () => ({
  loopbackHandler: (...args: unknown[]) => mockLoopbackHandler(...args),
}));

import { processJobMessage } from '../../src/backend/jobs/run/processJobMessage.server.js';

/**
 * The real `runHandler`, for the one test that wires it in. It is loaded here, with the file's
 * other imports, rather than inside that test: its module graph reaches every job handler and
 * through them the whole of `@curvenote/scms-core`, and a cold transform of it took longer than
 * the test's timeout on a loaded CI runner. Loading it at module scope keeps that cost out of
 * any test's clock. Only this module is real; its own imports still resolve to the mocks above.
 */
const { runHandler: actualRunHandler } = await vi.importActual<
  typeof import('../../src/backend/jobs/run/runHandler.server.js')
>('../../src/backend/jobs/run/runHandler.server.js');

describe('processJobMessage handshake validation', () => {
  beforeEach(() => {
    state.config = testConfig();
    mockVerifyHandshakeToken.mockReset();
    mockRunHandler.mockReset();
    mockHandleTransportFailure.mockReset();
    mockFindUnique.mockReset();
    mockFindUnique.mockResolvedValue({ id: 'job-1', job_type: 'LOOPBACK' });
  });

  const message = {
    job_id: 'job-1',
    job_type: 'LOOPBACK',
    handshake: 'valid-token',
  };

  const metadata = { deliveryCount: 1, messageId: 'msg-1' };

  test('rejects invalid handshake permanently', async () => {
    mockVerifyHandshakeToken.mockImplementation(() => {
      throw new Error('invalid');
    });

    await processJobMessage(message, metadata);

    expect(mockHandleTransportFailure).toHaveBeenCalledWith(
      'job-1',
      expect.objectContaining({
        reason: 'invalid_handshake',
      }),
    );
    expect(mockRunHandler).not.toHaveBeenCalled();
  });

  test('rejects jobId mismatch permanently', async () => {
    mockVerifyHandshakeToken.mockReturnValue({ jobId: 'other', aud: 'LOOPBACK' });

    await processJobMessage(message, metadata);

    expect(mockHandleTransportFailure).toHaveBeenCalled();
    expect(mockRunHandler).not.toHaveBeenCalled();
  });

  test('rejects aud !== job_type permanently', async () => {
    mockVerifyHandshakeToken.mockReturnValue({ jobId: 'job-1', aud: 'CHECK' });

    await processJobMessage(message, metadata);

    expect(mockHandleTransportFailure).toHaveBeenCalled();
    expect(mockRunHandler).not.toHaveBeenCalled();
  });

  test('runs handler when handshake is valid', async () => {
    mockVerifyHandshakeToken.mockReturnValue({ jobId: 'job-1', aud: 'LOOPBACK' });

    await processJobMessage(message, metadata);

    expect(mockRunHandler).toHaveBeenCalledWith('job-1', {
      handshakeJob: { jobId: 'job-1', jobType: 'LOOPBACK' },
    });
    expect(mockHandleTransportFailure).not.toHaveBeenCalled();
  });

  test('rethrows handler errors while delivery attempts remain', async () => {
    mockVerifyHandshakeToken.mockReturnValue({ jobId: 'job-1', aud: 'LOOPBACK' });
    mockRunHandler.mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(processJobMessage(message, metadata)).rejects.toThrow('ECONNREFUSED');
    expect(mockHandleTransportFailure).not.toHaveBeenCalled();
  });

  test('terminalizes handler throws after max delivery attempts', async () => {
    mockVerifyHandshakeToken.mockReturnValue({ jobId: 'job-1', aud: 'LOOPBACK' });
    mockRunHandler.mockRejectedValue(new Error('ECONNREFUSED'));

    await processJobMessage(message, { ...metadata, deliveryCount: 3 });

    expect(mockHandleTransportFailure).toHaveBeenCalledWith(
      'job-1',
      expect.objectContaining({
        reason: 'transport_exhausted',
        last_error: 'ECONNREFUSED',
      }),
    );
  });
});

/**
 * A message carries a queue stamp or a legacy handshake. Real stamps from
 * `machine.queueStamp`, the real verifier; only Prisma, `runHandler` and the transport failure are
 * mocked. Acceptance never depends on `api.machineTokenFormats.queue`: that flag decides only what
 * `dispatchJobWithHandshake` writes.
 */
describe('processJobMessage queue stamp', () => {
  const JOB = { id: 'job-1', type: 'LOOPBACK' };
  const metadata = { deliveryCount: 1, messageId: 'msg-1' };
  const spies: ReturnType<typeof vi.spyOn>[] = [];

  function stamped(stamp: string, extra: Record<string, unknown> = {}) {
    return { job_id: 'job-1', job_type: 'LOOPBACK', stamp, ...extra } as any;
  }

  function expectRan() {
    expect(mockHandleTransportFailure).not.toHaveBeenCalled();
    expect(mockRunHandler).toHaveBeenCalledWith('job-1', {
      handshakeJob: { jobId: 'job-1', jobType: 'LOOPBACK' },
    });
  }

  function expectInvalidStamp(lastError?: string | RegExp) {
    expect(mockRunHandler).not.toHaveBeenCalled();
    expect(mockHandleTransportFailure).toHaveBeenCalledOnce();
    const [jobId, params] = mockHandleTransportFailure.mock.calls[0];
    expect(jobId).toBe('job-1');
    expect(params).toMatchObject({ reason: 'invalid_stamp', source: 'dead_letter' });
    if (lastError) expect(params.last_error).toMatch(lastError);
  }

  beforeEach(() => {
    state.config = testConfig();
    mockVerifyHandshakeToken.mockReset();
    mockRunHandler.mockReset();
    mockHandleTransportFailure.mockReset();
    mockFindUnique.mockReset();
    mockLoopbackHandler.mockReset();
    mockFindUnique.mockResolvedValue({ id: 'job-1', job_type: 'LOOPBACK' });
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
      spies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
    }
  });
  afterEach(() => {
    spies.splice(0).forEach((spy) => spy.mockRestore());
  });

  test('runs a QUEUED job from a valid stamp', async () => {
    await processJobMessage(stamped(await machine.queueStamp(JOB)), metadata);
    expectRan();
    expect(mockVerifyHandshakeToken).not.toHaveBeenCalled();
  });

  test('a stamp minted 5 hours ago still runs its job', async () => {
    const now = Math.floor(Date.now() / 1000) - 5 * 60 * 60;
    await processJobMessage(stamped(await machine.queueStamp(JOB, { now })), metadata);
    expectRan();
  });

  test('a stamp for another job id fails permanently (invalid_stamp)', async () => {
    const stamp = await machine.queueStamp({ id: 'job-2', type: 'LOOPBACK' });
    await processJobMessage(stamped(stamp), metadata);
    expectInvalidStamp('Invalid queue stamp (message)');
  });

  test('a stamp for another job type fails permanently', async () => {
    const stamp = await machine.queueStamp({ id: 'job-1', type: 'CHECK' });
    await processJobMessage(stamped(stamp), metadata);
    expectInvalidStamp('Invalid queue stamp (message)');
  });

  test('a stamp signed with the handshake secret fails (typ/alg)', async () => {
    const withHandshakeSecret = await machine.queueStamp(JOB, {
      secret: TEST_SECRETS.handshakeSecret,
    });
    await processJobMessage(stamped(withHandshakeSecret), metadata);
    expectInvalidStamp('Invalid queue stamp (signature)');

    mockHandleTransportFailure.mockReset();
    const untyped = legacy.craftedToken({ iss: 'x', jobId: 'job-1', jobType: 'LOOPBACK' });
    await processJobMessage(stamped(untyped), metadata);
    expectInvalidStamp('Invalid queue stamp (typ)');
  });

  test('a job token in the stamp field fails', async () => {
    await processJobMessage(stamped(await machine.jobToken(JOB)), metadata);
    expectInvalidStamp('Invalid queue stamp (typ)');
  });

  test('a legacy handshake in the stamp field fails', async () => {
    await processJobMessage(stamped(legacy.jobToken('job-1', 'LOOPBACK')), metadata);
    expectInvalidStamp('Invalid queue stamp (typ)');
  });

  test('a stamp when api.machineTokens is absent fails permanently', async () => {
    state.config = testConfig({ api: { machineTokens: undefined } });
    await processJobMessage(stamped(await machine.queueStamp(JOB)), metadata);
    expectInvalidStamp('Queue stamp received but api.machineTokens is not configured');
  });

  test('a message with neither field fails permanently', async () => {
    await processJobMessage({ job_id: 'job-1', job_type: 'LOOPBACK' } as any, metadata);
    expectInvalidStamp('Queue message carries no stamp or handshake');
    expect(mockVerifyHandshakeToken).not.toHaveBeenCalled();
  });

  test('a message with both fields is decided by the stamp', async () => {
    const message = stamped(await machine.queueStamp(JOB), { handshake: 'garbage' });
    await processJobMessage(message, metadata);
    expectRan();
    expect(mockVerifyHandshakeToken).not.toHaveBeenCalled();
  });

  test('a message with both fields and a bad stamp fails, whatever the handshake says', async () => {
    mockVerifyHandshakeToken.mockReturnValue({ jobId: 'job-1', aud: 'LOOPBACK' });
    const message = stamped(await machine.queueStamp({ id: 'job-2', type: 'LOOPBACK' }), {
      handshake: 'valid-token',
    });
    await processJobMessage(message, metadata);
    expectInvalidStamp();
  });

  test('a legacy message still runs under queue: stamp (in-flight messages)', async () => {
    state.config = testConfig({ api: { machineTokenFormats: { queue: 'stamp' } } });
    mockVerifyHandshakeToken.mockReturnValue({ jobId: 'job-1', aud: 'LOOPBACK' });
    await processJobMessage(
      { job_id: 'job-1', job_type: 'LOOPBACK', handshake: 'valid-token' },
      metadata,
    );
    expectRan();
  });

  test('a stamped message still runs under queue: legacy (rollback)', async () => {
    state.config = testConfig({ api: { machineTokenFormats: { queue: 'legacy' } } });
    await processJobMessage(stamped(await machine.queueStamp(JOB)), metadata);
    expectRan();
  });

  test('a stamped message whose row has another job type fails permanently', async () => {
    mockFindUnique.mockResolvedValue({ id: 'job-1', job_type: 'CHECK' });
    await processJobMessage(stamped(await machine.queueStamp(JOB)), metadata);
    expect(mockRunHandler).not.toHaveBeenCalled();
    expect(mockHandleTransportFailure).toHaveBeenCalledOnce();
  });

  // The real runHandler loads every job handler: importing it cold under CI load can take longer
  // than a test's timeout, so it is loaded once here, outside the test's timer.
  let actualRunHandler: typeof RunHandler;
  beforeAll(async () => {
    const actual = await vi.importActual<{ runHandler: typeof RunHandler }>(
      '../../src/backend/jobs/run/runHandler.server.js',
    );
    actualRunHandler = actual.runHandler;
  }, 120_000);

  test('a stamped message for a row that is not QUEUED does nothing', async () => {
    mockRunHandler.mockImplementation(actualRunHandler);
    for (const status of [JobStatus.RUNNING, JobStatus.CANCELLED, JobStatus.COMPLETED]) {
      mockFindUnique.mockResolvedValue({ id: 'job-1', job_type: 'LOOPBACK', status });
      await processJobMessage(stamped(await machine.queueStamp(JOB)), metadata);
    }
    expect(mockRunHandler).toHaveBeenCalledTimes(3);
    expect(mockLoopbackHandler).not.toHaveBeenCalled();
    expect(mockHandleTransportFailure).not.toHaveBeenCalled();
  });

  test('the stamp never appears in a log line', async () => {
    const good = await machine.queueStamp(JOB);
    const bad = await machine.queueStamp({ id: 'job-2', type: 'LOOPBACK' });
    await processJobMessage(stamped(good), metadata);
    await processJobMessage(stamped(bad), metadata);
    mockRunHandler.mockRejectedValue(new Error('ECONNREFUSED'));
    await processJobMessage(stamped(good), { ...metadata, deliveryCount: 3 });
    const lines = spies.flatMap((spy) => spy.mock.calls.map(serializeArgs));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line).not.toContain(good);
      expect(line).not.toContain(bad);
    }
    expect(lines.some((line) => line.includes('"format":"stamp"'))).toBe(true);
  });
});
