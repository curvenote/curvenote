import type { PeerSenderSite } from '@curvenote/scms-core';
import { parsePeerOrigin } from '@curvenote/scms-peer';

export function receiverOriginFor(config: AppConfig, site: PeerSenderSite): string | null {
  const configured = site.receiverOrigin(config);
  if (!configured) {
    return null;
  }
  try {
    return parsePeerOrigin(configured, config.api.url);
  } catch (error) {
    console.error(`[peer] ${site.siteName} has no usable receiver origin`, error);
    return null;
  }
}
