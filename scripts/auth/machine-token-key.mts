/**
 * A new Ed25519 key for `api.machineTokens`: rotation stage 1 stages its public key in
 * `previousPublicKeys`; stage 2 makes it `kid` / `privateKeyPem`.
 *
 *   bun run --cwd curvenote auth:machine-token-key -- --out <file> [--kid <kid>]
 *
 * Writes the private key (PKCS#8 PEM) to --out with mode 0600 and refuses to overwrite a file.
 * Prints the kid (default: YYYY-MM of today, UTC), the public key (SPKI PEM) and its RFC 7638
 * thumbprint. Never prints the private key.
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { generateMachineTokenKey } from '../../packages/scms-server/src/backend/machine-tokens/keygen.server.js';

export type MachineTokenKeyArgs = { out: string; kid?: string };

export function parseMachineTokenKeyArgs(argv: string[]): MachineTokenKeyArgs {
  let out: string | undefined;
  let kid: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (flag === '--out' || flag === '--kid') {
      if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`);
      if (flag === '--out') out = value;
      else kid = value;
      i++;
    } else {
      throw new Error(`Unknown option ${flag}`);
    }
  }
  if (!out) throw new Error('--out <file> is required');
  return kid === undefined ? { out } : { kid, out };
}

/** Writes the private key to `out` (0600, never over a file) and returns what to print. */
export function writeMachineTokenKey(args: MachineTokenKeyArgs): string {
  const key = generateMachineTokenKey({ kid: args.kid });
  // 'wx': fail if the file exists; the mode applies to the new file
  writeFileSync(args.out, key.privateKeyPem, { flag: 'wx', mode: 0o600 });
  return [
    `kid: ${key.kid}`,
    `thumbprint: ${key.thumbprint}`,
    `private key written to: ${args.out}`,
    'public key:',
    key.publicKeyPem.trim(),
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(writeMachineTokenKey(parseMachineTokenKeyArgs(process.argv.slice(2))));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
