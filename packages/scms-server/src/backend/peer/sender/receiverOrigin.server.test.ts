// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';
import type { PeerSenderSite } from '@curvenote/scms-core';
import type { MessageActions } from '@curvenote/scms-peer';
import { receiverOriginFor } from './receiverOrigin.server.js';

const config = { api: { url: 'https://sender.example/v1' } } as unknown as AppConfig;

function site(receiverOrigin: string | null): PeerSenderSite {
  return {
    role: 'sender',
    siteName: 'test-site',
    receiverOrigin: () => receiverOrigin,
    messageActions: {} as MessageActions,
    notSentTransition: 'not_sent',
  };
}

describe('receiverOriginFor', () => {
  test('an origin with a trailing slash and an uppercase host is the plain origin', () => {
    const origin = receiverOriginFor(config, site('https://Receiver.example/'));
    expect(origin).toBe('https://receiver.example');
  });

  test('a site with no receiver configured has none', () => {
    expect(receiverOriginFor(config, site(null))).toBeNull();
  });

  test('a receiver that is not an origin counts as not configured, and says why', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const origin = receiverOriginFor(config, site('https://receiver.example/peer'));
    expect(origin).toBeNull();
    expect(log.mock.calls[0][0]).toContain('test-site');
    log.mockRestore();
  });
});
