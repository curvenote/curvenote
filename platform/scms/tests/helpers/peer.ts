/* eslint-disable import/no-extraneous-dependencies */
import { generateKeyPairSync } from 'node:crypto';
import {
  createSignedRequest,
  type PeerContext,
  type PeerIntegration,
  type PeerStore,
  type Workflow,
  type WorkflowPort,
} from '@curvenote/scms-peer';
import { createPeerContext } from '@curvenote/scms-server';

export const SCMS = 'https://scms.example';
export const PARTNER = 'https://partner.example';
const STRANGER = 'https://stranger.example';

type Partners = { scms: PeerContext; partner: PeerContext; stranger: PeerContext };

type Signed = { url: string; body: string; headers?: Record<string, string> };

function keysFor(kid: string) {
  const { privateKey } = generateKeyPairSync('ed25519');
  return { current: kid, keys: [{ ...privateKey.export({ format: 'jwk' }), kid } as never] };
}

function partnerStore(integration: PeerIntegration): PeerStore {
  const claimed = new Set<string>();
  return {
    find: async (issuer, wanted) => {
      if (issuer !== PARTNER || wanted !== integration) {
        return null;
      }
      return { integration, origin: issuer, status: 'ACTIVE' };
    },
    claimJti: async (issuer, jti) => {
      const key = `${issuer} ${jti}`;
      if (claimed.has(key)) {
        return false;
      }
      claimed.add(key);
      return true;
    },
  };
}

export function createPartners(integration: PeerIntegration): Partners {
  const keyPages = new Map<string, PeerContext>();
  const serveKeyPages = (async (input: string | URL | Request) => {
    const page = keyPages.get(new URL(String(input)).origin);
    if (!page) {
      return new Response('not found', { status: 404 });
    }
    return Response.json(page.keys.jwks);
  }) as typeof fetch;
  const peers = partnerStore(integration);
  const contextFor = (origin: string) =>
    createPeerContext({ origin, keys: keysFor(origin), peers, fetch: serveKeyPages });
  const partners = {
    scms: contextFor(SCMS),
    partner: contextFor(PARTNER),
    stranger: contextFor(STRANGER),
  };
  keyPages.set(PARTNER, partners.partner);
  keyPages.set(STRANGER, partners.stranger);
  return partners;
}

export function signedBy(from: PeerContext, { url, body, headers }: Signed): Promise<Request> {
  return createSignedRequest(url, body, { context: from, audience: SCMS, headers });
}

export function createMemoryWorkflow(workflow: Workflow): WorkflowPort {
  const states = new Map<string, string>();
  return {
    start: async (ref) => {
      states.set(ref, workflow.initialState);
      return workflow.initialState;
    },
    state: async (ref) => states.get(ref) ?? null,
    transition: async (ref, name) => {
      const found = workflow.transitions.find((item) => item.name === name);
      if (!found) {
        return { ok: false, reason: 'unknown-transition' };
      }
      if (found.sourceStateName !== null && found.sourceStateName !== states.get(ref)) {
        return { ok: false, reason: 'wrong-state' };
      }
      states.set(ref, found.targetStateName);
      return { ok: true, state: found.targetStateName };
    },
  };
}
