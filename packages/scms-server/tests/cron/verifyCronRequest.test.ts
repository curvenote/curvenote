/* eslint-disable import/no-extraneous-dependencies */
/**
 * `verifyCronRequest` is what every cron endpoint calls. It accepts a cron token
 * (`scms-cron+jwt`) whose one endpoint grant is this endpoint, and the legacy endpoint-scoped
 * handshake the cron runner signs; anything else is 401 (a cron token and a job token are
 * different types, read by different verifiers). Real tokens, real verifiers, no mocks.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CronEndpointScopes } from '@curvenote/scms-core';
import {
  TEST_SECRETS,
  caught,
  legacy,
  machine,
  serializeArgs,
  testConfig,
  userToken,
  users,
} from '../../src/testing/index.js';
import { verifyCronRequest } from '../../src/backend/cron/scopes.js';
import { createPreviewToken } from '../../src/backend/sign.previews.server.js';

const LOOPBACK = CronEndpointScopes.LOOPBACK; // POST:/v1/loopback
const ENDPOINT = { method: 'POST', path: '/v1/loopback' };

const spies: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  for (const method of ['log', 'info', 'warn', 'error'] as const) {
    spies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
  }
});
afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

async function status401(authHeader: string | null, expected = LOOPBACK, config = testConfig()) {
  const thrown = await caught(() => verifyCronRequest(authHeader, config, expected));
  expect(thrown).toBeInstanceOf(Response);
  expect((thrown as Response).status).toBe(401);
}

describe('verifyCronRequest', () => {
  test('accepts a cron token for its own endpoint', async () => {
    const token = await machine.cronToken(ENDPOINT);
    const result = await verifyCronRequest(`Bearer ${token}`, testConfig(), LOOPBACK);
    expect(result.format).toBe('scoped');
    expect(result.jti).toEqual(expect.any(String));
  });

  test('accepts a legacy scoped handshake for its own endpoint (today)', async () => {
    const token = legacy.cronToken(LOOPBACK);
    expect(await verifyCronRequest(`Bearer ${token}`, testConfig(), LOOPBACK)).toEqual({
      format: 'legacy',
    });
  });

  test('accepts a legacy scoped handshake when api.machineTokens is absent (today)', async () => {
    const config = testConfig({ api: { machineTokens: undefined } });
    const token = legacy.cronToken(LOOPBACK);
    expect(await verifyCronRequest(`Bearer ${token}`, config, LOOPBACK)).toEqual({
      format: 'legacy',
    });
  });

  test('refuses a cron token for another path or method', async () => {
    await status401(`Bearer ${await machine.cronToken({ method: 'POST', path: '/v1/other' })}`);
    await status401(`Bearer ${await machine.cronToken({ method: 'GET', path: '/v1/loopback' })}`);
    await status401(
      `Bearer ${await machine.cronToken(ENDPOINT)}`,
      CronEndpointScopes.PROMOTE_SCHEDULED,
    );
  });

  test('refuses a legacy scoped handshake for another endpoint', async () => {
    await status401(`Bearer ${legacy.cronToken(CronEndpointScopes.PROMOTE_SCHEDULED)}`);
  });

  test('refuses a job token and a legacy job handshake', async () => {
    await status401(`Bearer ${await machine.jobToken({ id: 'job-1', type: 'CONVERTER_TASK' })}`);
    await status401(`Bearer ${legacy.jobToken('job-1', 'CONVERTER_TASK')}`);
  });

  test('refuses a queue stamp, a preview token, a session token', async () => {
    await status401(`Bearer ${await machine.queueStamp({ id: 'job-1', type: 'LOOPBACK' })}`);
    await status401(
      `Bearer ${createPreviewToken('sub-1', TEST_SECRETS.previewIssuer, TEST_SECRETS.previewSecret)}`,
    );
    await status401(`Bearer ${userToken(users.user())}`);
  });

  test('refuses an expired cron token (16 minutes old)', async () => {
    const now = Math.floor(Date.now() / 1000) - 16 * 60;
    await status401(`Bearer ${await machine.cronToken(ENDPOINT, { now })}`);
  });

  test('refuses a cron token signed with an untrusted key', async () => {
    await status401(`Bearer ${await machine.cronToken(ENDPOINT, { key: 'other' })}`);
  });

  test('refuses a cron token when api.machineTokens is absent', async () => {
    const config = testConfig({ api: { machineTokens: undefined } });
    await status401(`Bearer ${await machine.cronToken(ENDPOINT)}`, LOOPBACK, config);
  });

  test('refuses a missing header, an empty bearer and garbage', async () => {
    await status401(null);
    await status401('Bearer ');
    await status401('Bearer not-a-token');
  });

  test('refuses when the expected scope is not a valid endpoint scope', async () => {
    const token = await machine.cronToken(ENDPOINT);
    await status401(`Bearer ${token}`, 'POST:/v1/loopback?x=1');
    await status401(`Bearer ${token}`, 'loopback');
  });

  test('never logs the token', async () => {
    const tokens = [
      await machine.cronToken(ENDPOINT),
      await machine.cronToken(ENDPOINT, { key: 'other' }),
      legacy.cronToken(LOOPBACK),
      legacy.cronToken(CronEndpointScopes.PROMOTE_SCHEDULED),
      await machine.jobToken({ id: 'job-1', type: 'CONVERTER_TASK' }),
    ];
    for (const token of tokens) {
      await caught(() => verifyCronRequest(`Bearer ${token}`, testConfig(), LOOPBACK));
    }
    const lines = spies.flatMap((spy) => spy.mock.calls.map(serializeArgs));
    for (const token of tokens) {
      for (const line of lines) expect(line).not.toContain(token);
    }
  });
});
