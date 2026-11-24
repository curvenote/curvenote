/* eslint-disable import/no-extraneous-dependencies */
/**
 * `dispatchJobWithHandshake` writes what `api.machineTokenFormats.queue` says. Under
 * `legacy` (the default) the message carries a 4 h legacy handshake, as before. Under `stamp` it
 * carries a queue stamp and no handshake: the stamp proves only that the SCMS wrote the message,
 * has no `aud` and never expires.
 *
 * Only the config and the pgmq send are mocked; the minter is real.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { testConfig } from '../../src/testing/index.js';
import {
  MachineTokensNotConfigured,
  peekTokenType,
} from '../../src/backend/machine-tokens/index.js';

const state = vi.hoisted(() => ({
  config: undefined as any,
  send: vi.fn(),
}));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));
vi.mock('../../src/backend/jobs/enqueue/pgmq/jobQueue.server.js', () => ({
  sendJobMessage: (...args: unknown[]) => state.send(...args),
}));

import { dispatchJobWithHandshake } from '../../src/backend/jobs/enqueue/dispatchJob.server.js';

const JOB = { id: 'job-1', job_type: 'LOOPBACK' };

function claimsOf(token: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}

function sentMessage(): Record<string, unknown> {
  expect(state.send).toHaveBeenCalledOnce();
  return state.send.mock.calls[0][0] as Record<string, unknown>;
}

beforeEach(() => {
  state.send.mockReset();
  state.send.mockResolvedValue({ messageId: '1' });
  state.config = testConfig();
});

describe('dispatchJobWithHandshake and api.machineTokenFormats.queue', () => {
  test('queue: legacy writes a handshake field and no stamp', async () => {
    await dispatchJobWithHandshake(JOB);
    const message = sentMessage();
    expect(Object.keys(message).sort()).toEqual(['handshake', 'job_id', 'job_type']);
    expect(peekTokenType(message.handshake as string)).toBe('legacy');
    expect(state.send.mock.calls[0][1]).toEqual({ idempotencyKey: 'job-1' });
  });

  test('queue: stamp writes a stamp field and no handshake', async () => {
    state.config = testConfig({ api: { machineTokenFormats: { queue: 'stamp' } } });
    await dispatchJobWithHandshake(JOB);
    const message = sentMessage();
    expect(Object.keys(message).sort()).toEqual(['job_id', 'job_type', 'stamp']);
    expect(message).not.toHaveProperty('handshake');
    expect(peekTokenType(message.stamp as string)).toBe('queue');
    expect(message.job_id).toBe('job-1');
    expect(message.job_type).toBe('LOOPBACK');
  });

  test('the stamp has no aud and no exp', async () => {
    state.config = testConfig({ api: { machineTokenFormats: { queue: 'stamp' } } });
    await dispatchJobWithHandshake(JOB);
    const claims = claimsOf(sentMessage().stamp as string);
    expect(Object.keys(claims).sort()).toEqual(['iat', 'iss', 'jobId', 'jobType']);
    expect(claims.jobId).toBe('job-1');
    expect(claims.jobType).toBe('LOOPBACK');
  });

  test('queue: stamp without api.machineTokens throws MachineTokensNotConfigured and sends nothing', async () => {
    state.config = testConfig({
      api: { machineTokens: undefined, machineTokenFormats: { queue: 'stamp' } },
    });
    await expect(dispatchJobWithHandshake(JOB)).rejects.toBeInstanceOf(MachineTokensNotConfigured);
    expect(state.send).not.toHaveBeenCalled();
  });

  test('the ee/sites and admin redispatch paths use the same function', () => {
    const curvenote = fileURLToPath(new URL('../../../../', import.meta.url));
    for (const rel of [
      'ee/sites/src/backend/jobs/schedule.server.ts',
      'platform/scms/app/routes/app/system.jobs/route.tsx',
    ]) {
      const text = readFileSync(`${curvenote}${rel}`, 'utf8');
      expect(text, rel).toMatch(/\bdispatchJobWithHandshake\b/);
      expect(text, rel).toMatch(/from '@curvenote\/scms-server'/);
      for (const other of ['createHandshakeToken', 'mintQueueStamp', 'sendJobMessage']) {
        expect(text, `${rel} calls ${other} itself`).not.toMatch(new RegExp(`\\b${other}\\s*\\(`));
      }
    }
  });
});
