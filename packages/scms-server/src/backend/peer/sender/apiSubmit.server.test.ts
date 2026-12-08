// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import type { PeerSenderSite, PeerSitesExtension } from '@curvenote/scms-core';
import type { MessageActions } from '@curvenote/scms-peer';
import { assertAcceptsApiSubmissions } from './apiSubmit.server.js';

const config = { app: { extensions: { bridge: {} } } } as unknown as AppConfig;

const sendingSite: PeerSenderSite = {
  role: 'sender',
  siteName: 'sending-site',
  receiverOrigin: () => 'https://receiver.example',
  messageActions: {} as MessageActions,
  notSentTransition: 'not_sent',
};

const extensions = [
  { id: 'bridge', getPeerSites: () => [sendingSite] },
] as unknown as PeerSitesExtension[];

function refusal(siteName: string): Response | null {
  try {
    assertAcceptsApiSubmissions({ $config: config, site: { name: siteName } }, extensions);
    return null;
  } catch (error) {
    return error as Response;
  }
}

describe('assertAcceptsApiSubmissions', () => {
  test('a site that sends to a partner refuses with 409 and says to use its form', async () => {
    const response = refusal('sending-site');
    expect(response?.status).toBe(409);
    const text = await response?.text();
    expect(text).toContain('submission form');
  });

  test('any other site accepts', () => {
    expect(refusal('other-site')).toBeNull();
  });
});
