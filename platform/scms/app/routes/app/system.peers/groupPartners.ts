import type { PeerDTO } from '@curvenote/scms-server';
import { DIRECTION_ORDER } from './directions';

export type Partner = { origin: string; host: string; peers: PeerDTO[] };

function directionRank(peer: PeerDTO): number {
  return DIRECTION_ORDER.indexOf(peer.integration);
}

export function groupPartners(peers: PeerDTO[]): Partner[] {
  const byOrigin = new Map<string, PeerDTO[]>();
  for (const peer of peers) {
    const rows = byOrigin.get(peer.origin) ?? [];
    rows.push(peer);
    byOrigin.set(peer.origin, rows);
  }
  return [...byOrigin].map(([origin, rows]) => ({
    origin,
    host: new URL(origin).host,
    peers: rows.sort((a, b) => directionRank(a) - directionRank(b)),
  }));
}
