export const SUBMIT_PATH = '/v1/peer/submission-receiver/submissions';
export const STATUS_PATH = '/v1/peer/submission-receiver/status';
export const WEBHOOK_PATH = '/v1/peer/submission-sender/webhook';
export const JWKS_PATH = '/.well-known/jwks.json';

export const SENDER_INTEGRATION = 'submission-sender';
export const RECEIVER_INTEGRATION = 'submission-receiver';

export const PEER_INTEGRATIONS = [SENDER_INTEGRATION, RECEIVER_INTEGRATION] as const;

export type PeerIntegration = (typeof PEER_INTEGRATIONS)[number];

export function isPeerIntegration(value: string): value is PeerIntegration {
  return (PEER_INTEGRATIONS as readonly string[]).includes(value);
}

export function pingPath(integration: PeerIntegration): string {
  return `/v1/peer/${integration}/ping`;
}

export function counterpart(integration: PeerIntegration): PeerIntegration {
  return integration === SENDER_INTEGRATION ? RECEIVER_INTEGRATION : SENDER_INTEGRATION;
}
