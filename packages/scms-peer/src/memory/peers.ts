import type { PeerRow, PeerStatus, PeerStore } from '../peers.js';

export type MemoryPeerStore = PeerStore & {
  setStatus(origin: string, status: PeerStatus): void;
};

export function createMemoryPeerStore(rows: PeerRow[]): MemoryPeerStore {
  const peers = rows.map((row) => ({ ...row }));
  const claimed = new Set<string>();
  return {
    find: async (origin, integration) =>
      peers.find((row) => row.origin === origin && row.integration === integration) ?? null,
    claimJti: async (issuer, jti) => {
      const key = `${issuer} ${jti}`;
      if (claimed.has(key)) {
        return false;
      }
      claimed.add(key);
      return true;
    },
    setStatus: (origin, status) => {
      for (const row of peers) {
        if (row.origin === origin) {
          row.status = status;
        }
      }
    },
  };
}

export function createSequentialIds(): (prefix: string) => string {
  const counts = new Map<string, number>();
  return (prefix) => {
    const next = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, next);
    return `${prefix}_${next}`;
  };
}
