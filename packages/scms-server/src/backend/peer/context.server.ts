import { uuidv7 } from 'uuidv7';
import type { Clock, PeerContext, PeerStore, Verifier } from '@curvenote/scms-peer';
import { createJoseSigner, createJoseVerifier } from './jose.server.js';
import { publicPeerJwks, readSigningKeys, type SigningKeys } from './keys.server.js';
import { createDbPeerStore } from './store.server.js';

const PEER_REQUEST_TIMEOUT_MS = 10000;

type PeerContextInput = {
  origin: string;
  keys: SigningKeys;
  peers: PeerStore;
  fetch?: typeof fetch;
  clock?: Clock;
  verifier?: Verifier;
};

let sharedVerifier: Verifier | undefined;

function getSharedVerifier(): Verifier {
  if (!sharedVerifier) {
    sharedVerifier = createJoseVerifier({ fetch: (input, init) => fetch(input, init) });
  }
  return sharedVerifier;
}

function createTransport(fetchImpl: typeof fetch): PeerContext['transport'] {
  return (request) => {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(PEER_REQUEST_TIMEOUT_MS)]);
    return fetchImpl(request, { signal, redirect: 'manual' });
  };
}

export function createPeerContext(input: PeerContextInput): PeerContext {
  const fetchImpl = input.fetch ?? fetch;
  return {
    origin: input.origin,
    keys: { signer: createJoseSigner(input.keys), jwks: publicPeerJwks(input.keys) },
    verifier: input.verifier ?? createJoseVerifier({ fetch: fetchImpl }),
    peers: input.peers,
    clock: input.clock ?? { now: () => Date.now() },
    transport: createTransport(fetchImpl),
    newId: () => uuidv7(),
  };
}

export function getPeerContext(config: AppConfig): PeerContext | null {
  const keys = readSigningKeys(config);
  if (!keys) {
    return null;
  }
  return createPeerContext({
    origin: new URL(config.api.url).origin,
    keys,
    peers: createDbPeerStore(),
    verifier: getSharedVerifier(),
  });
}
