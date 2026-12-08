// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { exportJWK, generateKeyPair } from 'jose';
import type { PeerSenderSite, Workflow } from '@curvenote/scms-core';
import { JWKS_PATH, type MessageActions } from '@curvenote/scms-peer';
import type { Context } from '../../context.server.js';
import type { PrivateEd25519Jwk } from '../keys.server.js';
import { createScmsSender } from './sender.server.js';

const ORIGIN = 'https://sender.example';

const workflow: Workflow = {
  version: 1,
  name: 'TEST_SENDER',
  label: 'Test sender',
  states: {},
  transitions: [],
  initialState: 'PENDING',
};

function site(receiverOrigin: string | null): PeerSenderSite {
  return {
    role: 'sender',
    siteName: 'test-site',
    receiverOrigin: () => receiverOrigin,
    messageActions: {} as MessageActions,
    notSentTransition: 'not_sent',
  };
}

function contextWith(api: Record<string, unknown>): Context {
  return { $config: { api: { url: `${ORIGIN}/v1`, ...api } } } as unknown as Context;
}

async function signingKeys() {
  const pair = await generateKeyPair('EdDSA', { extractable: true });
  const jwk = await exportJWK(pair.privateKey);
  return { current: 's-1', keys: [{ ...jwk, kid: 's-1' } as PrivateEd25519Jwk] };
}

describe('createScmsSender', () => {
  test('an SCMS without signing keys has no sender', () => {
    const sender = createScmsSender(contextWith({}), site('https://receiver.example'), workflow);
    expect(sender).toBeNull();
  });

  test('a site with no receiver configured has no sender', async () => {
    const keys = await signingKeys();
    const sender = createScmsSender(contextWith({ signingKeys: keys }), site(null), workflow);
    expect(sender).toBeNull();
  });

  test('a sender answers its public keys', async () => {
    const keys = await signingKeys();
    const context = contextWith({ signingKeys: keys });
    const sender = createScmsSender(context, site('https://receiver.example'), workflow);
    const response = await sender?.handle(new Request(`${ORIGIN}${JWKS_PATH}`));
    expect(response?.status).toBe(200);
    const body = await response?.json();
    expect(body.keys.map((key: { kid: string }) => key.kid)).toEqual(['s-1']);
  });
});
