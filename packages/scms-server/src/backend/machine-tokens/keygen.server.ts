/**
 * A new Ed25519 key for `api.machineTokens`. The `auth:machine-token-key` script
 * (scripts/auth/machine-token-key.mts) writes the private key to a file and prints the
 * rest; nothing here logs.
 */
import { createHash, generateKeyPairSync } from 'node:crypto';

export type GeneratedMachineTokenKey = {
  /** Default: `YYYY-MM` of `now`, in UTC. */
  kid: string;
  /** PKCS#8. */
  privateKeyPem: string;
  /** SPKI. */
  publicKeyPem: string;
  /** RFC 7638 (SHA-256 over `{"crv","kty","x"}`), base64url. */
  thumbprint: string;
};

export function generateMachineTokenKey(
  opts: { kid?: string; now?: Date } = {},
): GeneratedMachineTokenKey {
  const now = opts.now ?? new Date();
  const kid =
    opts.kid ?? `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const { x } = publicKey.export({ format: 'jwk' }) as { x: string };
  // RFC 7638: the required members only, in lexicographic order, with no whitespace
  const thumbprint = createHash('sha256')
    .update(JSON.stringify({ crv: 'Ed25519', kty: 'OKP', x }))
    .digest('base64url');
  return {
    kid,
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    thumbprint,
  };
}
