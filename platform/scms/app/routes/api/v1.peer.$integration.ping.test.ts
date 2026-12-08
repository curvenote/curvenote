/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { createSignedRequest } from '@curvenote/scms-peer';
import { createPeerContext } from '@curvenote/scms-server';

const HANDSHAKE_ISSUER = 'https://handshake.example';
const SCMS = 'https://scms.example';
const SENDER = 'https://sender.example';

const { getConfig, getPeerContext, withContext, withAPISecureContext } = vi.hoisted(() => ({
  getConfig: vi.fn(),
  getPeerContext: vi.fn(),
  withContext: vi.fn(),
  withAPISecureContext: vi.fn(),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...(actual as object), getConfig, getPeerContext, withContext, withAPISecureContext };
});

const { action } = await import('./v1.peer.$integration.ping');

function keysFor(kid: string) {
  const { privateKey } = generateKeyPairSync('ed25519');
  return { current: kid, keys: [{ ...privateKey.export({ format: 'jwk' }), kid } as never] };
}

function testContext(origin: string, fetchImpl?: typeof fetch) {
  return createPeerContext({
    origin,
    keys: keysFor('k1'),
    peers: {
      find: async (issuer, integration) =>
        issuer === SENDER && integration === 'submission-sender'
          ? { integration, origin: issuer, status: 'ACTIVE' }
          : null,
      claimJti: async () => true,
    },
    fetch: fetchImpl ?? ((async () => Response.json({ keys: [] })) as unknown as typeof fetch),
  });
}

function call(request: Request, integration: string) {
  return action({ request, params: { integration } } as never);
}

function post(integration: string, headers: Record<string, string> = {}) {
  const request = new Request(`${SCMS}/v1/peer/${integration}/ping`, {
    method: 'POST',
    headers,
    body: '{}',
  });
  return call(request, integration);
}

function b64(value: object) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('peer ping action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getConfig.mockResolvedValue({ api: { handshakeIssuer: HANDSHAKE_ISSUER } });
    getPeerContext.mockReturnValue(testContext(SCMS));
  });

  it('a ping with no token is 401 missing-token', async () => {
    const response = await post('submission-receiver');
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ ok: false, reason: 'missing-token' });
  });

  it('a ping for an unknown integration is 404', async () => {
    const response = await post('jobs');
    expect(response.status).toBe(404);
  });

  it('with no keys a ping is 503 not-configured', async () => {
    getPeerContext.mockReturnValue(null);
    const response = await post('submission-receiver');
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false, reason: 'not-configured' });
  });

  it('a handshake-looking bearer never reaches withContext', async () => {
    const token = [
      b64({ alg: 'EdDSA', typ: 'scms-peer+jwt', kid: 'k1' }),
      b64({
        iss: HANDSHAKE_ISSUER,
        aud: SCMS,
        exp: 9999999999,
        jti: 'jti-1',
        body_sha256: 'abc',
        htm: 'POST',
        htu: `${SCMS}/v1/peer/submission-receiver/ping`,
      }),
      'c2ln',
    ].join('.');
    const response = await post('submission-receiver', { Authorization: `Bearer ${token}` });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ ok: false, reason: 'not-trusted' });
    expect(withContext).not.toHaveBeenCalled();
    expect(withAPISecureContext).not.toHaveBeenCalled();
  });

  it('a signed ping from the counterpart integration is accepted', async () => {
    const sender = testContext(SENDER);
    const jwks = sender.keys.jwks;
    const receiver = testContext(SCMS, (async () =>
      Response.json(jwks)) as unknown as typeof fetch);
    getPeerContext.mockReturnValue(receiver);
    const request = await createSignedRequest(`${SCMS}/v1/peer/submission-receiver/ping`, '{}', {
      context: sender,
      audience: SCMS,
    });
    const response = await call(request, 'submission-receiver');
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });
});
