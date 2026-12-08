/**
 * `GET /.well-known/jwks.json` publishes the public keys that verify job and cron
 * tokens (current first, then `previousPublicKeys`), for verifiers outside the SCMS. Off by
 * default (`api.machineTokens.publishJwks`): 404, as before the route existed. Never a private
 * member, never the private key, never the queue stamp secret.
 */
import { describe, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { createLocalJWKSet, createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import {
  jwksResponse,
  loadMachineTokenKeys,
  mintCronToken,
  mintJobToken,
  publicJwks,
} from '../../src/backend/machine-tokens/index.js';
import { TEST_MACHINE_KEYS, testConfig, testTokenProfile } from '../../src/testing/index.js';

function ed25519(kid: string) {
  const pair = generateKeyPairSync('ed25519');
  return {
    kid,
    privateKeyPem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    x: (pair.publicKey.export({ format: 'jwk' }) as { x: string }).x,
  };
}

const OLD = ed25519('old-1');
const STAGED = ed25519('next-1');

function config(machineTokens: Record<string, unknown> = {}) {
  return testConfig({
    api: {
      machineTokens: {
        publishJwks: true,
        previousPublicKeys: [
          { kid: STAGED.kid, publicKeyPem: STAGED.publicKeyPem },
          { kid: OLD.kid, publicKeyPem: OLD.publicKeyPem },
        ],
        ...machineTokens,
      },
    } as any,
  });
}

const JOB = { id: 'job-1', type: 'CONVERTER_TASK', invokedBy: 'user-invoker', tokenVersion: 1 };

function get(method = 'GET') {
  return new Request('https://scms.test/.well-known/jwks.json', { method });
}

describe('publicJwks', () => {
  it('publicJwks lists the current key first, then previous keys, each with kty, crv, x, kid, alg, use only', async () => {
    const { keys } = await publicJwks(config());
    expect(keys.map((key) => key.kid)).toEqual([TEST_MACHINE_KEYS.kid, STAGED.kid, OLD.kid]);
    for (const key of keys) {
      expect(Object.keys(key).sort()).toEqual(['alg', 'crv', 'kid', 'kty', 'use', 'x']);
      expect(key).toMatchObject({ kty: 'OKP', crv: 'Ed25519', alg: 'EdDSA', use: 'sig' });
    }
    expect(keys[1].x).toBe(STAGED.x);
    expect(keys[2].x).toBe(OLD.x);
  });

  it('no key has d; the serialized set contains neither the private PEM nor the stamp secret', async () => {
    // Both PEM encodings of the private key: as configured (LF) and with CRLF line breaks
    for (const privateKeyPem of [
      TEST_MACHINE_KEYS.privateKeyPem,
      TEST_MACHINE_KEYS.privateKeyPem.replace(/\n/g, '\r\n'),
    ]) {
      const set = await publicJwks(config({ privateKeyPem }));
      const text = JSON.stringify(set);
      for (const key of set.keys) expect(key).not.toHaveProperty('d');
      expect(text).not.toContain('"d"');
      const body = TEST_MACHINE_KEYS.privateKeyPem
        .split('\n')
        .filter((line) => line && !line.startsWith('-----'))
        .join('');
      expect(text).not.toContain(body);
      expect(text).not.toContain('PRIVATE KEY');
      expect(text).not.toContain(TEST_MACHINE_KEYS.queueStampSecret);
      const response = await jwksResponse(get(), config({ privateKeyPem }));
      const served = await response.text();
      expect(served).not.toContain(body);
      expect(served).not.toContain('PRIVATE KEY');
      expect(served).not.toContain(TEST_MACHINE_KEYS.queueStampSecret);
      expect(served).not.toContain('"d"');
      // The private key's own d member, as node would export it
      const d = (
        (await import('node:crypto'))
          .createPrivateKey(TEST_MACHINE_KEYS.privateKeyPem)
          .export({ format: 'jwk' }) as { d: string }
      ).d;
      expect(served).not.toContain(d);
    }
  });

  it('an outside verifier: createLocalJWKSet(publicJwks) verifies a minted job token and a cron token (jwtVerify, algorithms EdDSA)', async () => {
    const cfg = config();
    const keys = (await loadMachineTokenKeys(cfg))!;
    const jwks = createLocalJWKSet(await publicJwks(cfg));
    const job = await mintJobToken(JOB, testTokenProfile('CONVERTER_TASK'), keys);
    const cron = await mintCronToken({ method: 'POST', path: '/v1/loopback' }, keys);
    for (const { token } of [job, cron]) {
      const { payload, protectedHeader } = await jwtVerify(token, jwks, {
        algorithms: ['EdDSA'],
        issuer: keys.issuer,
        audience: keys.audience,
        typ: headerOf(token).typ,
      });
      expect(payload.jti).toBeTruthy();
      expect(protectedHeader.kid).toBe(TEST_MACHINE_KEYS.kid);
    }
  });

  it('an outside verifier over HTTP: createRemoteJWKSet with customFetch calling jwksResponse verifies a token; after the key is retired the old token fails', async () => {
    // Stage 2: OLD is no longer signing but still published; a token it signed verifies
    const stage2 = config({
      kid: STAGED.kid,
      privateKeyPem: STAGED.privateKeyPem,
      previousPublicKeys: [
        { kid: OLD.kid, publicKeyPem: OLD.publicKeyPem },
        { kid: TEST_MACHINE_KEYS.kid, publicKeyPem: TEST_MACHINE_KEYS.publicKeyPem },
      ],
    });
    const stage3 = config({
      kid: STAGED.kid,
      privateKeyPem: STAGED.privateKeyPem,
      previousPublicKeys: [],
    });
    const underTestKey = await mintJobToken(
      JOB,
      testTokenProfile('CONVERTER_TASK'),
      (await loadMachineTokenKeys(testConfig()))!,
    );
    const remote = (cfg: AppConfig) =>
      createRemoteJWKSet(new URL('https://scms.test/.well-known/jwks.json'), {
        [customFetch]: (url: string, init: RequestInit) =>
          jwksResponse(new Request(url, init as RequestInit), cfg),
      } as any);
    const verifyWith = (cfg: AppConfig) =>
      jwtVerify(underTestKey.token, remote(cfg), { algorithms: ['EdDSA'] });
    await expect(verifyWith(stage2)).resolves.toMatchObject({
      protectedHeader: { kid: TEST_MACHINE_KEYS.kid },
    });
    await expect(verifyWith(stage3)).rejects.toMatchObject({ code: 'ERR_JWKS_NO_MATCHING_KEY' });
  });
});

describe('jwksResponse', () => {
  it('jwksResponse is 404 when publishJwks is unset, false, or machineTokens is absent', async () => {
    for (const cfg of [
      testConfig(),
      config({ publishJwks: false }),
      testConfig({ api: { machineTokens: undefined } }),
    ]) {
      const response = await jwksResponse(get(), cfg);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('');
    }
  });

  it('jwksResponse is 200 with Cache-Control public, max-age=300 and Content-Type application/json', async () => {
    const response = await jwksResponse(get(), config());
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(response.headers.get('Content-Type')).toBe('application/json');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const body = await response.json();
    expect(body).toEqual(await publicJwks(config()));
  });

  it('HEAD is 200 with the same headers and no body', async () => {
    const response = await jwksResponse(get('HEAD'), config());
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(await response.text()).toBe('');
  });

  it('jwksResponse lists the peer signing keys, public half only, even when publishJwks is off', async () => {
    const peer = peerKeys('peer-1');
    const response = await jwksResponse(get(), testConfig({ api: { signingKeys: peer } } as any));
    expect(response.status).toBe(200);
    const { keys } = await response.json();
    expect(keys.map((key: { kid: string }) => key.kid)).toEqual(['peer-1']);
    expect(keys[0]).not.toHaveProperty('d');
  });

  it('jwksResponse lists the machine token keys, then the peer signing keys', async () => {
    const response = await jwksResponse(get(), withPeerKeys(config(), peerKeys('peer-1')));
    const { keys } = await response.json();
    expect(keys.map((key: { kid: string }) => key.kid)).toEqual([
      TEST_MACHINE_KEYS.kid,
      STAGED.kid,
      OLD.kid,
      'peer-1',
    ]);
  });

  it('jwksResponse is 500 when a peer signing key has a machine token kid', async () => {
    const response = await jwksResponse(
      get(),
      withPeerKeys(config(), peerKeys(TEST_MACHINE_KEYS.kid)),
    );
    expect(response.status).toBe(500);
  });

  it('POST is 405', async () => {
    expect((await jwksResponse(get('POST'), config())).status).toBe(405);
    // Even when publishing is off, a POST is not answered as a GET would be
    expect((await jwksResponse(get('POST'), testConfig())).status).toBe(405);
  });
});

function peerKeys(kid: string) {
  const { privateKey } = generateKeyPairSync('ed25519');
  return { current: kid, keys: [{ ...privateKey.export({ format: 'jwk' }), kid }] };
}

function withPeerKeys(cfg: AppConfig, signingKeys: ReturnType<typeof peerKeys>): AppConfig {
  return { ...cfg, api: { ...cfg.api, signingKeys } } as AppConfig;
}

/** The protected header of a compact JWS. */
function headerOf(token: string): { typ?: string; kid?: string } {
  return JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());
}
