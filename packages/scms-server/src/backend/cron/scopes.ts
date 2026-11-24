import {
  CronEndpointScopes,
  type CronEndpointScope,
  cronEndpointScope,
  error401,
  machine,
} from '@curvenote/scms-core/server';
import { type SignHandshakeTokenClaims, verifyHandshakeToken } from '../sign.handshake.server.js';
import { authorize } from '../authz/authorize.js';
import { loadMachineTokenKeys } from '../machine-tokens/keys.server.js';
import { peekTokenType, verifyCronToken } from '../machine-tokens/verify.server.js';
import { parseCronEndpointScope } from './endpoints.js';

export { CronEndpointScopes, type CronEndpointScope, cronEndpointScope };

export type CronHandshakeConfig = {
  api: {
    handshakeIssuer: string;
    handshakeSigningSecret: string;
  };
};

export function assertEndpointScope(
  claims: SignHandshakeTokenClaims | undefined,
  expected: string,
): void {
  if (claims?.endpoint_scope !== expected) {
    throw error401('Invalid endpoint scope');
  }
}

function parseBearerToken(authHeader: string | null): string | undefined {
  if (!authHeader) return undefined;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return (match?.[1] ?? authHeader).trim() || undefined;
}

/**
 * Lightweight auth for cron callback routes — verify signature/issuer then assert endpoint_scope.
 * Does NOT use Context or decodeTokenPayload (scoped tokens omit aud).
 */
export function verifyEndpointScopedHandshake(
  authHeader: string | null,
  config: CronHandshakeConfig,
  expected: CronEndpointScope | string,
): SignHandshakeTokenClaims {
  const token = parseBearerToken(authHeader);
  if (!token) {
    throw error401('Missing bearer token');
  }

  const claims = verifyHandshakeToken(
    token,
    config.api.handshakeIssuer,
    config.api.handshakeSigningSecret,
  );
  assertEndpointScope(claims, expected);
  // A cron token never carries job claims, so a job handshake can never double as one
  if ('aud' in claims || 'jobId' in claims) {
    throw error401('Invalid endpoint scope');
  }
  return claims;
}

/**
 * Auth for a cron endpoint: accepts a cron token whose one endpoint grant is `expected`
 * (verified whenever `api.machineTokens` is configured, whatever `api.machineTokenFormats.cron`
 * says), or the legacy endpoint-scoped handshake as `verifyEndpointScopedHandshake` reads it.
 * Anything else, a job token or a legacy job handshake included, throws a 401 Response.
 * Registering an endpoint with `getCronEndpoints` means its route calls this. Never logs the token.
 */
export async function verifyCronRequest(
  authHeader: string | null,
  config: AppConfig | CronHandshakeConfig,
  expected: CronEndpointScope | string,
): Promise<{ format: 'legacy' | 'scoped'; jti?: string }> {
  const token = parseBearerToken(authHeader);
  const endpoint = parseCronEndpointScope(expected);
  if (!token || !endpoint) throw error401('Invalid cron request');

  switch (peekTokenType(token)) {
    case 'cron': {
      let verified: Awaited<ReturnType<typeof verifyCronToken>> | undefined;
      try {
        const keys = await loadMachineTokenKeys(config as AppConfig);
        if (keys) verified = await verifyCronToken(token, keys);
      } catch {
        verified = undefined;
      }
      if (
        !verified?.ok ||
        !authorize(verified.principal, machine.endpointsInvoke, { kind: 'endpoint', ...endpoint })
      ) {
        throw error401('Invalid cron token');
      }
      return { format: 'scoped', jti: verified.claims.jti };
    }
    case 'legacy': {
      try {
        verifyEndpointScopedHandshake(authHeader, config, expected);
      } catch {
        throw error401('Invalid endpoint scope');
      }
      return { format: 'legacy' };
    }
    default:
      throw error401('Invalid cron request');
  }
}
