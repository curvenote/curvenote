/**
 * The machine token key set, read from `api.machineTokens`.
 *
 * Absent → null: nothing can be minted or verified. Set → `kid`, `privateKeyPem` (Ed25519, PKCS#8)
 * and `queueStampSecret` (at least 32 characters, in every environment) are required; the issuer
 * may not be one an older verifier claims; neither secret may share a value with any other signing
 * secret (CDN keys included); and the published test key is refused outside
 * the relaxed config environments (test, ci-test, development), as `privateKeyPem` and as a
 * `previousPublicKeys` entry. Errors name config paths, never values.
 *
 * Rotation: `previousPublicKeys` (at most 4) holds both the staged next key and retired
 * ones, each Ed25519 under its own kid and its own public key; `previousQueueStampSecrets` (at most
 * 2) holds stamp secrets that still verify, each at least 32 characters and distinct from every
 * other signing secret.
 */
import { createPrivateKey, createPublicKey } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { importPKCS8, importSPKI } from 'jose';
import {
  SIGNING_SECRET_MIN_LENGTH,
  configEnvironmentFromEnv,
  findSharedSecrets,
  isRelaxedSecretEnvironment,
  isTestMachineKey,
  isTestMachinePublicKey,
} from '../../config-secrets.js';
import { MachineTokensConfigError, type MachineTokenKeys } from './types.js';

const KID = /^[A-Za-z0-9._-]{1,64}$/;
const BASE = 'api.machineTokens';

const MAX_PREVIOUS_PUBLIC_KEYS = 4;
const MAX_PREVIOUS_QUEUE_STAMP_SECRETS = 2;

const MACHINE_SECRET_KEYS: readonly string[] = [
  `${BASE}.privateKeyPem`,
  `${BASE}.queueStampSecret`,
];

/** Ours: the two fixed machine secrets and each previous queue stamp secret. */
function isMachineSecretKey(key: string) {
  return MACHINE_SECRET_KEYS.includes(key) || key.startsWith(`${BASE}.previousQueueStampSecrets[`);
}

function stampSecretLongEnough(secret: string) {
  return secret.replace(/\0+$/, '').length >= SIGNING_SECRET_MIN_LENGTH;
}

/** The raw Ed25519 public key (the JWK `x`), to catch one key under two kids. */
function publicX(key: KeyObject): string {
  return (key.export({ format: 'jwk' }) as { x?: string }).x ?? '';
}

const cache = new WeakMap<object, Map<string, Promise<MachineTokenKeys | null>>>();

function requiredString(value: unknown, key: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new MachineTokensConfigError(`${BASE}.${key} is required when ${BASE} is set`);
  }
  return value;
}

function ed25519(make: () => KeyObject, path: string): KeyObject {
  let key: KeyObject;
  try {
    key = make();
  } catch {
    throw new MachineTokensConfigError(`${path} is not a readable PEM key`);
  }
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new MachineTokensConfigError(`${path} must be an Ed25519 key`);
  }
  return key;
}

async function load(
  config: AppConfig,
  environment: string | undefined,
): Promise<MachineTokenKeys | null> {
  const api = (config as { api?: Record<string, unknown> }).api ?? {};
  const block = api.machineTokens as Record<string, unknown> | undefined;
  if (block == null) return null;
  if (typeof block !== 'object') throw new MachineTokensConfigError(`${BASE} must be an object`);

  const kid = requiredString(block.kid, 'kid');
  if (!KID.test(kid)) throw new MachineTokensConfigError(`${BASE}.kid must match ${KID.source}`);
  const privateKeyPem = requiredString(block.privateKeyPem, 'privateKeyPem');
  const queueStampSecret = requiredString(block.queueStampSecret, 'queueStampSecret');
  if (!isRelaxedSecretEnvironment(environment) && isTestMachineKey(privateKeyPem)) {
    throw new MachineTokensConfigError(
      `${BASE}.privateKeyPem is the published test key; it is accepted only in test, ci-test and development`,
    );
  }

  const issuer = block.issuer ?? api.url;
  if (typeof issuer !== 'string' || issuer.length === 0) {
    throw new MachineTokensConfigError(`${BASE}.issuer (or api.url) is required`);
  }
  const audience = block.audience ?? api.url;
  if (typeof audience !== 'string' || audience.length === 0) {
    throw new MachineTokensConfigError(`${BASE}.audience (or api.url) is required`);
  }
  if (issuer === api.handshakeIssuer) {
    throw new MachineTokensConfigError(`${BASE}.issuer may not equal api.handshakeIssuer`);
  }
  if (issuer === api.previewIssuer) {
    throw new MachineTokensConfigError(`${BASE}.issuer may not equal api.previewIssuer`);
  }
  if (issuer.endsWith('/tokens/session') || issuer.endsWith('/tokens/user')) {
    throw new MachineTokensConfigError(
      `${BASE}.issuer may not end in /tokens/session or /tokens/user`,
    );
  }

  const previousStampSecrets = block.previousQueueStampSecrets ?? [];
  if (!Array.isArray(previousStampSecrets)) {
    throw new MachineTokensConfigError(`${BASE}.previousQueueStampSecrets must be an array`);
  }
  if (previousStampSecrets.length > MAX_PREVIOUS_QUEUE_STAMP_SECRETS) {
    throw new MachineTokensConfigError(
      `${BASE}.previousQueueStampSecrets holds at most ${MAX_PREVIOUS_QUEUE_STAMP_SECRETS} entries`,
    );
  }
  for (const [i, secret] of previousStampSecrets.entries()) {
    if (typeof secret !== 'string' || secret.length === 0) {
      throw new MachineTokensConfigError(
        `${BASE}.previousQueueStampSecrets[${i}] must be a non-empty string`,
      );
    }
  }

  // The shared secret list (CDN keys included), compared as findSecretProblems compares them
  for (const { keys } of findSharedSecrets(config)) {
    const ours = keys.find(isMachineSecretKey);
    if (!ours) continue;
    const others = keys.filter((key) => key !== ours);
    throw new MachineTokensConfigError(`${ours} may not equal ${others.join(', ')}`);
  }
  if (!stampSecretLongEnough(queueStampSecret)) {
    throw new MachineTokensConfigError(
      `${BASE}.queueStampSecret must be at least ${SIGNING_SECRET_MIN_LENGTH} characters`,
    );
  }
  for (const [i, secret] of (previousStampSecrets as string[]).entries()) {
    if (!stampSecretLongEnough(secret)) {
      throw new MachineTokensConfigError(
        `${BASE}.previousQueueStampSecrets[${i}] must be at least ${SIGNING_SECRET_MIN_LENGTH} characters`,
      );
    }
  }

  const privateKeyObject = ed25519(() => createPrivateKey(privateKeyPem), `${BASE}.privateKeyPem`);
  const publicKeyPem = createPublicKey(privateKeyObject)
    .export({ type: 'spki', format: 'pem' })
    .toString();
  const privateKey = await importPKCS8(
    privateKeyObject.export({ type: 'pkcs8', format: 'pem' }).toString(),
    'EdDSA',
  );
  const verifyKeys = new Map<string, CryptoKey>([[kid, await importSPKI(publicKeyPem, 'EdDSA')]]);
  const publicKeysSeen = new Set<string>([publicX(createPublicKey(privateKeyObject))]);

  const previous = block.previousPublicKeys ?? [];
  if (!Array.isArray(previous)) {
    throw new MachineTokensConfigError(`${BASE}.previousPublicKeys must be an array`);
  }
  if (previous.length > MAX_PREVIOUS_PUBLIC_KEYS) {
    throw new MachineTokensConfigError(
      `${BASE}.previousPublicKeys holds at most ${MAX_PREVIOUS_PUBLIC_KEYS} keys (staged and retired)`,
    );
  }
  for (const [i, entry] of previous.entries()) {
    const path = `${BASE}.previousPublicKeys[${i}]`;
    const entryKid = (entry as Record<string, unknown> | null)?.kid;
    const entryPem = (entry as Record<string, unknown> | null)?.publicKeyPem;
    if (typeof entryKid !== 'string' || !KID.test(entryKid)) {
      throw new MachineTokensConfigError(`${path}.kid must match ${KID.source}`);
    }
    if (verifyKeys.has(entryKid)) {
      throw new MachineTokensConfigError(`${path}.kid repeats a kid already in use`);
    }
    if (typeof entryPem !== 'string' || entryPem.length === 0) {
      throw new MachineTokensConfigError(`${path}.publicKeyPem is required`);
    }
    // The published test public key would verify what the repository's test key signs
    if (!isRelaxedSecretEnvironment(environment) && isTestMachinePublicKey(entryPem)) {
      throw new MachineTokensConfigError(
        `${path}.publicKeyPem is the published test key; it is accepted only in test, ci-test and development`,
      );
    }
    const publicKey = ed25519(() => createPublicKey(entryPem), `${path}.publicKeyPem`);
    const x = publicX(publicKey);
    if (publicKeysSeen.has(x)) {
      throw new MachineTokensConfigError(
        `${path}.publicKeyPem repeats a public key already in use under another kid`,
      );
    }
    publicKeysSeen.add(x);
    verifyKeys.set(
      entryKid,
      await importSPKI(publicKey.export({ type: 'spki', format: 'pem' }).toString(), 'EdDSA'),
    );
  }

  return {
    issuer,
    audience,
    kid,
    privateKey,
    verifyKeys,
    queueStampKey: new TextEncoder().encode(queueStampSecret),
    previousQueueStampKeys: (previousStampSecrets as string[]).map((secret) =>
      new TextEncoder().encode(secret),
    ),
  };
}

/**
 * null when `api.machineTokens` is absent. Rejects with a `MachineTokensConfigError` naming key
 * paths (never values) when it is invalid. `environment` is the config environment (default: as
 * the SCMS build resolves it from the process environment, `configEnvironmentFromEnv`); outside
 * test, ci-test and development the published test key is refused. Cached per config object and
 * environment; a failure is not cached.
 */
export function loadMachineTokenKeys(
  config: AppConfig,
  opts: { environment?: string } = {},
): Promise<MachineTokenKeys | null> {
  const environment = 'environment' in opts ? opts.environment : configEnvironmentFromEnv();
  const slot = environment ?? '';
  let byEnvironment = cache.get(config);
  if (!byEnvironment) {
    byEnvironment = new Map();
    cache.set(config, byEnvironment);
  }
  const cached = byEnvironment.get(slot);
  if (cached) return cached;
  const loading = load(config, environment);
  byEnvironment.set(slot, loading);
  loading.catch(() => byEnvironment.delete(slot));
  return loading;
}
