/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createScopedHandshakeToken, verifyCronRequest } from '@curvenote/scms-server';
import { machine, testConfig } from '@curvenote/scms-server/testing';
import { CronEndpointScopes, cronEndpointScope } from '@curvenote/scms-core';

const ISSUER = 'https://scms.test/handshake';
const KEY = 'test-signing-secret';

const state = vi.hoisted(() => ({ config: undefined as unknown }));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>();
  return {
    ...actual,
    getConfig: vi.fn(async () => state.config),
    verifyCronRequest: vi.fn(actual.verifyCronRequest),
  };
});

const { action, loader } = await import('./route');

function createRequest(method: string, auth?: string): Request {
  return new Request('http://localhost/v1/loopback', {
    method,
    headers: auth ? { Authorization: auth } : {},
  });
}

describe('loopback route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.config = { api: { handshakeIssuer: ISSUER, handshakeSigningSecret: KEY } };
  });

  it('returns loopback JSON for POST when scoped handshake is valid', async () => {
    const token = createScopedHandshakeToken(CronEndpointScopes.LOOPBACK, ISSUER, KEY);
    const response = await action({ request: createRequest('POST', `Bearer ${token}`) } as never);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.message).toContain('loopback');
    expect(body.endpoint_scope).toBe(CronEndpointScopes.LOOPBACK);
    expect(body.version).toBeTruthy();
  });

  it('returns loopback JSON for GET when scoped handshake is valid', async () => {
    const scope = cronEndpointScope('GET', '/v1/loopback');
    const token = createScopedHandshakeToken(scope, ISSUER, KEY);
    const response = await loader({ request: createRequest('GET', `Bearer ${token}`) } as never);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.message).toContain('loopback');
    expect(body.endpoint_scope).toBe(scope);
  });

  it('returns 401 when Authorization is missing or invalid', async () => {
    const missing = await action({ request: createRequest('POST') } as never);
    expect(missing.status).toBe(401);

    const wrong = await action({ request: createRequest('POST', 'Bearer not-a-token') } as never);
    expect(wrong.status).toBe(401);
  });
});

/** The loopback verifies with verifyCronRequest, so it accepts a cron token too. */
describe('loopback route and verifyCronRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.config = testConfig();
  });

  it('calls verifyCronRequest with its own scope', async () => {
    const auth = `Bearer ${await machine.cronToken({ method: 'POST', path: '/v1/loopback' })}`;
    const response = await action({ request: createRequest('POST', auth) } as never);
    expect(verifyCronRequest).toHaveBeenCalledWith(auth, state.config, CronEndpointScopes.LOOPBACK);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.endpoint_scope).toBe(CronEndpointScopes.LOOPBACK);
  });

  it('calls verifyCronRequest with the scope of the method used', async () => {
    const auth = `Bearer ${await machine.cronToken({ method: 'GET', path: '/v1/loopback' })}`;
    const response = await loader({ request: createRequest('GET', auth) } as never);
    expect(verifyCronRequest).toHaveBeenCalledWith(auth, state.config, 'GET:/v1/loopback');
    expect(response.status).toBe(200);
  });

  it('answers 401 when it throws', async () => {
    vi.mocked(verifyCronRequest).mockRejectedValueOnce(new Response(null, { status: 401 }));
    const auth = `Bearer ${await machine.cronToken({ method: 'POST', path: '/v1/loopback' })}`;
    const response = await action({ request: createRequest('POST', auth) } as never);
    expect(response.status).toBe(401);
  });

  it('answers 401 to a cron token for another endpoint', async () => {
    const auth = `Bearer ${await machine.cronToken({ method: 'POST', path: '/v1/jobs/promote-scheduled' })}`;
    const response = await action({ request: createRequest('POST', auth) } as never);
    expect(response.status).toBe(401);
  });
});
