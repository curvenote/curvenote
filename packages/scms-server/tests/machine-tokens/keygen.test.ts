/**
 * `generateMachineTokenKey` makes a new Ed25519 key for `api.machineTokens` (the
 * `auth:machine-token-key` script prints all but the private key).
 */
import { describe, expect, it } from 'vitest';
import { createPublicKey } from 'node:crypto';
import { calculateJwkThumbprint } from 'jose';
import {
  generateMachineTokenKey,
  loadMachineTokenKeys,
  mintJobToken,
  verifyJobToken,
} from '../../src/backend/machine-tokens/index.js';
import {
  jobRow,
  machine,
  memoryJobLookup,
  testConfig,
  testTokenProfile,
} from '../../src/testing/index.js';

describe('generateMachineTokenKey', () => {
  it('the generated key loads through loadMachineTokenKeys and mints a verifiable token', async () => {
    const generated = generateMachineTokenKey({ kid: 'gen-1' });
    expect(generated.privateKeyPem).toContain('BEGIN PRIVATE KEY');
    expect(generated.publicKeyPem).toContain('BEGIN PUBLIC KEY');
    const keys = await loadMachineTokenKeys(
      testConfig({
        api: { machineTokens: { kid: generated.kid, privateKeyPem: generated.privateKeyPem } },
      }),
      { environment: 'production' },
    );
    expect(keys!.kid).toBe('gen-1');
    const { token } = await mintJobToken(
      { id: 'job-1', type: 'CONVERTER_TASK', invokedBy: 'user-invoker', tokenVersion: 1 },
      testTokenProfile('CONVERTER_TASK'),
      keys!,
    );
    expect(
      (await verifyJobToken(token, keys!, { jobs: memoryJobLookup([jobRow({ id: 'job-1' })]) })).ok,
    ).toBe(true);
    // Not the test key: its tokens do not verify with the test keys
    expect(
      (
        await verifyJobToken(token, await machine.keys(), {
          jobs: memoryJobLookup([jobRow({ id: 'job-1' })]),
        })
      ).ok,
    ).toBe(false);
  });

  it('kid defaults to YYYY-MM', () => {
    expect(generateMachineTokenKey({ now: new Date('2027-03-09T12:00:00Z') }).kid).toBe('2027-03');
    expect(generateMachineTokenKey({ now: new Date('2026-12-31T23:59:59Z') }).kid).toBe('2026-12');
    expect(generateMachineTokenKey().kid).toMatch(/^\d{4}-\d{2}$/);
  });

  it('thumbprint equals calculateJwkThumbprint of the public JWK', async () => {
    const generated = generateMachineTokenKey();
    const jwk = createPublicKey(generated.publicKeyPem).export({ format: 'jwk' });
    expect(generated.thumbprint).toBe(await calculateJwkThumbprint(jwk as any, 'sha256'));
  });

  it('each call makes a new key', () => {
    expect(generateMachineTokenKey().publicKeyPem).not.toBe(generateMachineTokenKey().publicKeyPem);
  });
});
