import type { MessageActions } from '@curvenote/scms-peer';
import type { ClientExtension, ServerExtension } from './types.js';
import { getExtensionConfig } from './utils.js';

export type PeerSenderSite = {
  role: 'sender';
  siteName: string;
  receiverOrigin: (config: AppConfig) => string | null;
  messageActions: MessageActions;
  notSentTransition: string;
  notSetUpMessage?: string;
};

export type PeerReceiverSite = { role: 'receiver'; siteName: string };

type PeerSite = PeerSenderSite | PeerReceiverSite;

export type PeerSitesExtension = ClientExtension & Pick<ServerExtension, 'getPeerSites'>;

function peerSites(config: AppConfig, extensions: PeerSitesExtension[]): PeerSite[] {
  return extensions
    .filter((extension) => getExtensionConfig(config, extension.id))
    .flatMap((extension) => extension.getPeerSites?.() ?? []);
}

export function resolvePeerSender(
  config: AppConfig,
  extensions: PeerSitesExtension[],
  siteName: string,
): PeerSenderSite | undefined {
  return peerSites(config, extensions).find(
    (site): site is PeerSenderSite => site.role === 'sender' && site.siteName === siteName,
  );
}

export function resolvePeerReceiver(
  config: AppConfig,
  extensions: PeerSitesExtension[],
): PeerReceiverSite | undefined {
  return peerSites(config, extensions).find(
    (site): site is PeerReceiverSite => site.role === 'receiver',
  );
}
