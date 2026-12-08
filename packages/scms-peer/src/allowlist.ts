import { SENDER_INTEGRATION, type PeerIntegration } from './contract.js';
import { parsePeerOrigin } from './origin.js';
import type { PeerRow, PeerStore } from './peers.js';

type AllowlistOptions = {
  self: string;
  partners: readonly string[];
  claimJti: PeerStore['claimJti'];
};

export type AllowlistPeerStore = PeerStore & { rows: readonly Readonly<PeerRow>[] };

function parseSelf(self: string): void {
  try {
    new URL(self);
  } catch {
    throw new Error(`${self} is not this service's origin: not a URL`);
  }
}

export function createAllowlistPeerStore(options: AllowlistOptions): AllowlistPeerStore {
  parseSelf(options.self);
  const origins = new Set(
    options.partners.map((partner) => parsePeerOrigin(partner, options.self)),
  );
  const rows = Object.freeze(
    [...origins].map((origin) =>
      Object.freeze<PeerRow>({ origin, integration: SENDER_INTEGRATION, status: 'ACTIVE' }),
    ),
  );
  return {
    rows,
    async find(origin: string, integration: PeerIntegration): Promise<PeerRow | null> {
      return rows.find((row) => row.origin === origin && row.integration === integration) ?? null;
    },
    claimJti: options.claimJti,
  };
}
