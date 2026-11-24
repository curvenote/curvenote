/**
 * Real signed tokens for tests, minted by the SCMS's own minters with the test secrets.
 *
 * A handshake reaches a real `Context` only by verifying one of these: no test sets
 * `$verifiedHandshakeToken` or `$handshakeClaims` by hand.
 */
import { createPublicKey } from 'node:crypto';
import jwt from 'jsonwebtoken';
import {
  createHandshakeToken,
  createScopedHandshakeToken,
} from '../backend/sign.handshake.server.js';
import { createSessionToken } from '../backend/sign.tokens.server.js';
import { TEST_IDS } from './users.js';

export const TEST_SECRETS = {
  handshakeIssuer: `${TEST_IDS.origin}/handshake`,
  handshakeSecret: 'test-handshake-signing-secret',
  /** A second secret, for a token signed with the wrong key. */
  otherSecret: 'some-other-signing-secret',
  previewIssuer: TEST_IDS.origin,
  previewSecret: 'test-preview-secret',
  jwtSigningSecret: 'test-jwt-signing-secret',
} as const;

/**
 * Test-only Ed25519 key, the same PEM as `platform/scms/.app-config.secrets.test.yml` (and listed
 * as a sample value, so a deployment that copies it stops). Never used outside tests.
 */
const TEST_MACHINE_PRIVATE_KEY_PEM =
  '-----BEGIN PRIVATE KEY-----\n' +
  'MC4CAQAwBQYDK2VwBCIEIJtsauYiRtqwBSPYXLDeyRs4PeRMpkZSmhJHFVk6m/d4\n' +
  '-----END PRIVATE KEY-----\n';

/** The scoped machine token keys `testConfig()` holds as `api.machineTokens`. */
export const TEST_MACHINE_KEYS = {
  issuer: `${TEST_IDS.origin}/v1`,
  audience: `${TEST_IDS.origin}/v1`,
  kid: 'test-2026-11',
  privateKeyPem: TEST_MACHINE_PRIVATE_KEY_PEM,
  publicKeyPem: createPublicKey(TEST_MACHINE_PRIVATE_KEY_PEM)
    .export({ type: 'spki', format: 'pem' })
    .toString(),
  queueStampSecret: 'test-queue-stamp-secret-for-local-tests-only',
} as const;

const inOneHour = () => Math.floor(Date.now() / 1000) + 60 * 60;

export const legacy = {
  /** A job handshake as the SCMS mints it today (`aud` = job type, `jobId`). */
  jobToken(
    jobId: string,
    jobType: string,
    opts: { exp?: number; secret?: string; issuer?: string } = {},
  ): string {
    return createHandshakeToken(
      jobId,
      jobType,
      opts.issuer ?? TEST_SECRETS.handshakeIssuer,
      opts.secret ?? TEST_SECRETS.handshakeSecret,
      opts.exp,
    );
  },

  /** A cron / internal endpoint token as the SCMS mints it today (`endpoint_scope` only). */
  cronToken(scope: string, opts: { exp?: number } = {}): string {
    return createScopedHandshakeToken(
      scope,
      TEST_SECRETS.handshakeIssuer,
      TEST_SECRETS.handshakeSecret,
      opts.exp,
    );
  },

  /**
   * A correctly signed token with claims no minter produces. `iss` and `exp` default to the test
   * issuer and one hour from now; pass `undefined` explicitly to drop one.
   */
  craftedToken(claims: Record<string, unknown>, opts: { secret?: string } = {}): string {
    const full: Record<string, unknown> = {
      iss: TEST_SECRETS.handshakeIssuer,
      exp: inOneHour(),
      ...claims,
    };
    for (const key of Object.keys(full)) if (full[key] === undefined) delete full[key];
    return jwt.sign(full, opts.secret ?? TEST_SECRETS.handshakeSecret, { algorithm: 'HS256' });
  },
};

/**
 * A user session token as `POST /v1/login` mints it for the CLI (`iss` ends in /tokens/session),
 * signed with the test config's `jwtSigningSecret`. `withContext` verifies it and loads the user.
 */
export function userToken(user: {
  id: string;
  display_name?: string | null;
  email?: string | null;
}): string {
  return createSessionToken(
    user as Parameters<typeof createSessionToken>[0],
    `${TEST_IDS.origin}/v1`,
    `${TEST_IDS.origin}/v1/tokens/session`,
    'test token',
    `${TEST_IDS.origin}/v1/tokens/config`,
    TEST_SECRETS.jwtSigningSecret,
  );
}
