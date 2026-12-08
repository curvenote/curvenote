// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { MessageActions } from '@curvenote/scms-peer';
import { resolvePeerReceiver, resolvePeerSender } from './peerSites.js';
import type { PeerReceiverSite, PeerSenderSite } from './peerSites.js';
import type { ServerExtension } from './types.js';

const sender: PeerSenderSite = {
  role: 'sender',
  siteName: 'test-site',
  receiverOrigin: () => 'https://receiver.example',
  messageActions: {} as MessageActions,
  notSentTransition: 'not_sent',
};

const receiver: PeerReceiverSite = { role: 'receiver', siteName: 'test-recv' };

function appConfigWith(extensions: Record<string, unknown>): AppConfig {
  return { app: { extensions } } as unknown as AppConfig;
}

const allEnabled = appConfigWith({
  plain: {},
  peer: {},
  sends: {},
  first: {},
  second: {},
  ext: {},
});

function extension(partial: Partial<ServerExtension>): ServerExtension {
  return {
    id: partial.id ?? 'ext',
    name: 'Extension',
    description: 'Test extension',
    registerNavigation: () => [],
    ...partial,
  };
}

describe('resolvePeerSender', () => {
  const extensions = [
    extension({ id: 'plain' }),
    extension({ id: 'peer', getPeerSites: () => [receiver, sender] }),
  ];

  it('returns the sender declared for the site', () => {
    expect(resolvePeerSender(allEnabled, extensions, 'test-site')).toBe(sender);
  });

  it('returns undefined for a site no extension sends from', () => {
    expect(resolvePeerSender(allEnabled, extensions, 'other-site')).toBeUndefined();
  });

  it('never returns a receiver, even when its site name matches', () => {
    expect(resolvePeerSender(allEnabled, extensions, 'test-recv')).toBeUndefined();
  });

  it('skips an extension that has no config', () => {
    expect(
      resolvePeerSender(appConfigWith({ plain: {} }), extensions, 'test-site'),
    ).toBeUndefined();
  });

  it('skips an extension whose config has enabled set to false', () => {
    const config = appConfigWith({ peer: { enabled: false } });
    expect(resolvePeerSender(config, extensions, 'test-site')).toBeUndefined();
  });
});

describe('resolvePeerReceiver', () => {
  it('returns the first receiver any extension declares', () => {
    const second: PeerReceiverSite = { role: 'receiver', siteName: 'second-recv' };
    const extensions = [
      extension({ id: 'sends', getPeerSites: () => [sender] }),
      extension({ id: 'first', getPeerSites: () => [receiver] }),
      extension({ id: 'second', getPeerSites: () => [second] }),
    ];
    expect(resolvePeerReceiver(allEnabled, extensions)).toBe(receiver);
  });

  it('returns undefined when no extension receives', () => {
    const extensions = [extension({ getPeerSites: () => [sender] })];
    expect(resolvePeerReceiver(allEnabled, extensions)).toBeUndefined();
  });

  it('returns the receiver of an enabled extension', () => {
    const extensions = [extension({ id: 'first', getPeerSites: () => [receiver] })];
    expect(resolvePeerReceiver(appConfigWith({ first: {} }), extensions)).toBe(receiver);
  });

  it('skips a receiving extension that is not enabled in the config', () => {
    const extensions = [
      extension({ id: 'first', getPeerSites: () => [receiver] }),
      extension({
        id: 'second',
        getPeerSites: () => [{ role: 'receiver', siteName: 'second-recv' }],
      }),
    ];
    const config = appConfigWith({ first: { enabled: false }, second: {} });
    expect(resolvePeerReceiver(config, extensions)?.siteName).toBe('second-recv');
    expect(resolvePeerReceiver(appConfigWith({}), extensions)).toBeUndefined();
  });
});
