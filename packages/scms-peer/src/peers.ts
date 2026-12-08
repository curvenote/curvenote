import type { Clock } from './clock.js';
import type { PeerIntegration } from './contract.js';
import type { KeyPair, Transport, Verifier } from './token.js';

export const PEER_STATUSES = ['INACTIVE', 'ACTIVE'] as const;

export type PeerStatus = (typeof PEER_STATUSES)[number];

export type PeerRow = { integration: PeerIntegration; origin: string; status: PeerStatus };

export type PeerStore = {
  find(origin: string, integration: PeerIntegration): Promise<PeerRow | null>;
  claimJti(issuer: string, jti: string, expiresAt: number): Promise<boolean>;
};

export type PeerContext = {
  origin: string;
  keys: KeyPair;
  verifier: Verifier;
  peers: PeerStore;
  clock: Clock;
  transport: Transport;
  newId: (prefix: string) => string;
};
