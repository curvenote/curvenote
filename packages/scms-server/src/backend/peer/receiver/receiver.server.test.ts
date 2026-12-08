// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { exportJWK, generateKeyPair } from 'jose';
import type { Workflow } from '@curvenote/scms-core';
import { JWKS_PATH } from '@curvenote/scms-peer';
import type { Context } from '../../context.server.js';
import type { PrivateEd25519Jwk } from '../keys.server.js';
import { createScmsReceiver } from './receiver.server.js';

const ORIGIN = 'https://receiver.example';

const site = {
  name: 'test-recv',
  workflow: {
    version: 1,
    name: 'TEST_RECV',
    label: 'Test receiver',
    states: {},
    transitions: [],
    initialState: 'RECEIVED',
  } satisfies Workflow,
};

function contextWith(api: Record<string, unknown>): Context {
  return { $config: { api: { url: `${ORIGIN}/v1`, ...api } } } as unknown as Context;
}

async function signingKeys() {
  const pair = await generateKeyPair('EdDSA', { extractable: true });
  const jwk = await exportJWK(pair.privateKey);
  return { current: 'r-1', keys: [{ ...jwk, kid: 'r-1' } as PrivateEd25519Jwk] };
}

describe('createScmsReceiver', () => {
  test('an SCMS without signing keys has no receiver', () => {
    expect(createScmsReceiver(contextWith({}), site)).toBeNull();
  });

  test('an SCMS with signing keys answers its public keys', async () => {
    const keys = await signingKeys();
    const receiver = createScmsReceiver(contextWith({ signingKeys: keys }), site);
    const response = await receiver?.handle(new Request(`${ORIGIN}${JWKS_PATH}`));
    expect(response?.status).toBe(200);
    const body = await response?.json();
    expect(body.keys.map((key: { kid: string }) => key.kid)).toEqual(['r-1']);
  });
});
