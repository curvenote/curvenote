// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { exportJWK, generateKeyPair } from 'jose';
import { publicPeerJwks, readSigningKeys } from './keys.server.js';

async function privateKey(kid: string) {
  const pair = await generateKeyPair('EdDSA', { extractable: true });
  const jwk = await exportJWK(pair.privateKey);
  return { ...jwk, kid };
}

function configWith(signingKeys: unknown) {
  return { api: { signingKeys } } as unknown as AppConfig;
}

describe('readSigningKeys', () => {
  test('no signingKeys means no keys', () => {
    expect(readSigningKeys({ api: {} } as unknown as AppConfig)).toBeNull();
    expect(publicPeerJwks(null)).toEqual({ keys: [] });
  });

  test('the public set lists every key without its private part', async () => {
    const first = await privateKey('a-1');
    const second = await privateKey('a-2');
    const keys = readSigningKeys(configWith({ current: 'a-1', keys: [first, second] }));
    const { keys: published } = publicPeerJwks(keys);
    expect(published.map((k) => k.kid)).toEqual(['a-1', 'a-2']);
    for (const key of published) {
      expect(key.kty).toBe('OKP');
      expect(key.crv).toBe('Ed25519');
      expect(typeof key.x).toBe('string');
      expect('d' in key).toBe(false);
    }
  });

  test('stray private members in a configured key never reach the key page', async () => {
    const key = await privateKey('a-1');
    const stray = { p: 'p', q: 'q', dp: 'dp', dq: 'dq', qi: 'qi', oth: [], k: 'k' };
    const keys = readSigningKeys(configWith({ current: 'a-1', keys: [{ ...key, ...stray }] }));
    const page = JSON.stringify(publicPeerJwks(keys));
    for (const member of ['d', ...Object.keys(stray)]) {
      expect(page).not.toContain(`"${member}":`);
    }
    const [published] = publicPeerJwks(keys).keys;
    expect(Object.keys(published).sort()).toEqual(['alg', 'crv', 'kid', 'kty', 'use', 'x']);
  });

  test('a current kid that is not in keys is refused', async () => {
    const key = await privateKey('a-1');
    const config = configWith({ current: 'x', keys: [key] });
    expect(() => readSigningKeys(config)).toThrow(/current kid "x" is not in signingKeys.keys/);
  });

  test('a key without a private part is refused', async () => {
    const publicOnly = await privateKey('a-1');
    delete publicOnly.d;
    const config = configWith({ current: 'a-1', keys: [publicOnly] });
    expect(() => readSigningKeys(config)).toThrow(/"a-1" has no private key/);
  });

  test('a key that is not Ed25519 is refused', async () => {
    const ed25519 = await privateKey('a-1');
    const key = { ...ed25519, crv: 'P-256' };
    const config = configWith({ current: 'a-1', keys: [key] });
    expect(() => readSigningKeys(config)).toThrow(/"a-1" is not an Ed25519 key/);
  });

  test('two keys with the same kid are refused', async () => {
    const first = await privateKey('a-1');
    const second = await privateKey('a-1');
    const config = configWith({ current: 'a-1', keys: [first, second] });
    expect(() => readSigningKeys(config)).toThrow(/kid "a-1" appears twice/);
  });
});
