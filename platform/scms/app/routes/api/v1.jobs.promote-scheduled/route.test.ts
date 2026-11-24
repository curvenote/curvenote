/* eslint-disable import/no-extraneous-dependencies */
/** promote-scheduled verifies with verifyCronRequest (a cron token or a legacy scoped handshake). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CronEndpointScopes, verifyCronRequest } from '@curvenote/scms-server';
import { legacy, machine, testConfig } from '@curvenote/scms-server/testing';

const { promoteScheduledJobs } = vi.hoisted(() => ({
  promoteScheduledJobs: vi.fn(async () => undefined),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>();
  return {
    ...actual,
    promoteScheduledJobs,
    getConfig: vi.fn(async () => testConfig()),
    verifyCronRequest: vi.fn(actual.verifyCronRequest),
  };
});

vi.mock('@vercel/functions', () => ({
  waitUntil: (promise: Promise<unknown>) => promise,
}));

const { action } = await import('./route');

function createRequest(auth?: string): Request {
  return new Request('http://localhost/v1/jobs/promote-scheduled', {
    method: 'POST',
    headers: auth ? { Authorization: auth } : {},
    body: '{}',
  });
}

const OWN = { method: 'POST', path: '/v1/jobs/promote-scheduled' };

describe('promote-scheduled action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls verifyCronRequest with its own scope', async () => {
    const auth = `Bearer ${await machine.cronToken(OWN)}`;
    const response = await action({ request: createRequest(auth) } as never);
    expect(verifyCronRequest).toHaveBeenCalledWith(
      auth,
      expect.anything(),
      CronEndpointScopes.PROMOTE_SCHEDULED,
    );
    expect(response.status).toBe(202);
    expect(promoteScheduledJobs).toHaveBeenCalledOnce();
  });

  it('accepts a legacy scoped handshake for its own scope (today)', async () => {
    const auth = `Bearer ${legacy.cronToken(CronEndpointScopes.PROMOTE_SCHEDULED)}`;
    const response = await action({ request: createRequest(auth) } as never);
    expect(response.status).toBe(202);
  });

  it('answers 401 when it throws', async () => {
    vi.mocked(verifyCronRequest).mockRejectedValueOnce(new Response(null, { status: 401 }));
    const response = await action({
      request: createRequest(`Bearer ${await machine.cronToken(OWN)}`),
    } as never);
    expect(response.status).toBe(401);
    expect(promoteScheduledJobs).not.toHaveBeenCalled();
  });

  it('answers 401 to a cron token for the loopback, and to no token', async () => {
    const other = `Bearer ${await machine.cronToken({ method: 'POST', path: '/v1/loopback' })}`;
    expect((await action({ request: createRequest(other) } as never)).status).toBe(401);
    expect((await action({ request: createRequest() } as never)).status).toBe(401);
    expect(promoteScheduledJobs).not.toHaveBeenCalled();
  });
});
