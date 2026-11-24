/**
 * Checks the app config's signing secrets: the secrets that sign tokens, cookies or URLs, or
 * that authenticate a caller. Two secrets must never hold the same value (a token signed for one
 * purpose would then verify for the other), and outside test, ci-test and development each must
 * be at least 32 characters long and must not be a value from the sample or test config. A
 * secret must not contain a control character (a PEM key may hold line breaks), and values are
 * compared and measured without trailing NUL bytes, since an HMAC key padded with them is the
 * same key.
 *
 * The one copy of these rules. It imports nothing but Node's own `node:crypto`, so a deploy job
 * that has not installed the workspace can run it: `scripts/check-config-secrets.mjs` uses it in
 * the SCMS build and on a merged APP_CONFIG.json (`--config-json`), and
 * `@curvenote/scms-server` re-exports it (`src/config-secrets.ts`, typed by `config-secrets.d.mts`)
 * for `getConfig`, which runs it once when the server first loads its config.
 *
 * Pure: it reads the config it is given and returns problems as key names. It never returns,
 * logs or throws a secret value.
 *
 * `api.vercel.cron.secret` is not in the schema (the `api` section allows keys it does not list),
 * but an extension's cron hook accepts it as a bearer secret, so it is checked when it is set.
 *
 * Left out on purpose: secrets issued by third parties (OAuth client secrets, the Firebase and
 * GCP keyfiles, storage keys, the Resend, Slack and Segment keys, extension API keys) and
 * `api.analyticsSecret`, which no code reads. The Resend API key also signs unsubscribe tokens;
 * that stays as it is and out of this check.
 */

import { createPrivateKey, createPublicKey } from 'node:crypto';

/** Minimum length of a signing secret outside test, ci-test and development. */
export const SIGNING_SECRET_MIN_LENGTH = 32;

/** Config environments where short secrets and sample values are allowed (shared ones never are). */
export const RELAXED_SECRET_ENVIRONMENTS = Object.freeze(['test', 'ci-test', 'development']);

/**
 * Secret values from the tracked sample and test configs (`.app-config.sample.yml`,
 * `platform/scms/.app-config*.test.yml`), and the placeholders they used before. A
 * deployment that holds one of these copied it from a public file. A test keeps this list in step
 * with the files.
 */
export const SAMPLE_SECRET_VALUES = Object.freeze([
  // platform/scms/.app-config.secrets.test.yml
  'test-jwt-signing-secret-for-local-tests-only',
  'test-handshake-signing-secret-for-local-tests-only',
  'test-preview-signing-secret-for-local-tests-only',
  'test-queue-consumer-secret-for-local-tests-only',
  'test-cron-tick-secret-for-local-tests-only',
  'test-auth-cookie-secret-for-local-tests-only',
  'test-theme-session-secret-for-local-tests-only',
  'test-checks-relay-api-key-for-local-tests-only',
  'test-queue-stamp-secret-for-local-tests-only',
  'test-vercel-cron-secret-for-local-tests-only',
  'test-relay-notify-signing-secret-for-local-tests-only',
  // The test-only Ed25519 key (api.machineTokens.privateKeyPem), as the YAML block holds it.
  '-----BEGIN PRIVATE KEY-----\nMC4CAQAwBQYDK2VwBCIEIJtsauYiRtqwBSPYXLDeyRs4PeRMpkZSmhJHFVk6m/d4\n-----END PRIVATE KEY-----\n',
  'dGVzdC1wcnYtY2RuLWtleQ==',
  'dGVzdC10bXAtY2RuLWtleQ==',
  // Earlier test and sample placeholders
  'qwerty',
  'QWERTY',
  'cron-test-secret',
]);

/**
 * The public key (SPKI DER, base64) of the test-only Ed25519 key in
 * `platform/scms/.app-config.secrets.test.yml` (`api.machineTokens.privateKeyPem`). The key is
 * public, so a deployment holding it in any PEM encoding (CRLF, a YAML `|-` block, other line
 * lengths) is caught by the key it derives, not by its text. A test keeps it in step with the
 * file.
 */
export const TEST_MACHINE_PUBLIC_KEY_SPKI =
  'MCowBQYDK2VwAyEAsLfHDhG8ebA4+D6vr7Fs8CQggNqJyzmNGjK0SHxziJs=';

/** A PEM with each line trimmed, CRLF or CR line breaks as LF and blank lines dropped. */
function normalizePem(pem) {
  return `${pem
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n')}\n`;
}

/**
 * Whether `pem` is the published test machine key, however it is encoded. False for anything that
 * is not a readable private key. Never throws, and never returns or logs the key.
 */
export function isTestMachineKey(pem) {
  if (typeof pem !== 'string' || pem.length === 0) return false;
  try {
    const spki = createPublicKey(createPrivateKey(normalizePem(pem)))
      .export({ type: 'spki', format: 'der' })
      .toString('base64');
    return spki === TEST_MACHINE_PUBLIC_KEY_SPKI;
  } catch {
    return false;
  }
}

/**
 * Whether `pem` is the published test machine key's public half, however it is encoded (in
 * `api.machineTokens.previousPublicKeys` it would verify every token the repository's test private
 * key signs). False for anything that is not a readable public key. Never throws.
 */
export function isTestMachinePublicKey(pem) {
  if (typeof pem !== 'string' || pem.length === 0) return false;
  try {
    const spki = createPublicKey(normalizePem(pem)).export({ type: 'spki', format: 'der' });
    return spki.toString('base64') === TEST_MACHINE_PUBLIC_KEY_SPKI;
  } catch {
    return false;
  }
}

/** @app-config's default environment aliases. */
const ENVIRONMENT_ALIASES = Object.freeze({ prod: 'production', dev: 'development' });

/**
 * The config environment as the SCMS build and @app-config resolve it from the process
 * environment: VITE_APP_CONFIG_ENV, else APP_CONFIG_ENV, NODE_ENV, ENV (the first set), with
 * @app-config's aliases (`prod`, `dev`). Undefined when none is set.
 */
export function configEnvironmentFromEnv(env = process.env) {
  for (const name of ['VITE_APP_CONFIG_ENV', 'APP_CONFIG_ENV', 'NODE_ENV', 'ENV']) {
    const value = env[name];
    if (typeof value === 'string' && value.length > 0) return ENVIRONMENT_ALIASES[value] ?? value;
  }
  return undefined;
}

/** Whether the short and sample-value checks are relaxed in this config environment. */
export function isRelaxedSecretEnvironment(environment) {
  return !!environment && RELAXED_SECRET_ENVIRONMENTS.includes(environment);
}

/** Signing secrets at fixed paths, in the order problems list them. */
const FIXED_SECRET_PATHS = [
  ['api', 'jwtSigningSecret'],
  ['api', 'handshakeSigningSecret'],
  ['api', 'previewSigningSecret'],
  ['api', 'queueConsumerSecret'],
  ['api', 'cron', 'secret'],
  ['api', 'vercel', 'cron', 'secret'],
  ['api', 'authCookieSecret'],
  ['api', 'sessionSecret'],
  ['api', 'machineTokens', 'privateKeyPem'],
  ['api', 'machineTokens', 'queueStampSecret'],
  ['api', 'notifyCapabilitySecret'],
  ['app', 'checks', 'relayNotifySigningSecret'],
  ['app', 'checks', 'relayNotifySigningSecretPrevious'],
];

/**
 * An extension's inbound email hook may check a Standard Webhooks signature with
 * `app.extensions.<id>.inboundEmail.signingSecret`. One entry per extension that sets it, after
 * the fixed paths, in the order the config lists the extensions.
 */
const EXTENSION_INBOUND_EMAIL_SECRET = ['inboundEmail', 'signingSecret'];

/** Signing secrets after the private CDN keys. */
const TRAILING_SECRET_PATHS = [
  ['app', 'checks', 'relayApiKey'],
  ['auth', 'bluesky', 'privateKeyPem'],
];

/**
 * Standard Webhooks secrets, used as their key: the base64 after `whsec_`, else the
 * UTF-8 bytes. A key shorter than `WEBHOOK_MIN_KEY_BYTES` lets anyone sign (`whsec_` alone decodes
 * to an empty key), so it is a `weak_key` problem in every environment.
 */
const WEBHOOK_SECRET_KEYS = new Set([
  'app.checks.relayNotifySigningSecret',
  'app.checks.relayNotifySigningSecretPrevious',
]);

/** Whether `key` names a Standard Webhooks secret: a fixed one, or an extension's inbound email one. */
function isWebhookSecretKey(key) {
  return (
    WEBHOOK_SECRET_KEYS.has(key) ||
    (key.startsWith('app.extensions.') &&
      key.endsWith(`.${EXTENSION_INBOUND_EMAIL_SECRET.join('.')}`))
  );
}

/** The shortest Standard Webhooks key the SCMS checks with and the relay signs with. */
export const WEBHOOK_MIN_KEY_BYTES = 32;

/** A Standard Webhooks secret's key length in bytes, as the SCMS and the relay decode it. */
function webhookKeyBytes(value) {
  return value.startsWith('whsec_')
    ? Buffer.from(value.slice('whsec_'.length), 'base64').length
    : Buffer.byteLength(value, 'utf8');
}

/** Secrets in PEM form, whose lines are separated by line breaks. */
const PEM_SECRET_KEYS = new Set(['api.machineTokens.privateKeyPem', 'auth.bluesky.privateKeyPem']);

/**
 * @typedef {object} SecretEntry
 * @property {string} key The key name, e.g. `api.jwtSigningSecret`.
 * @property {string} value The value without trailing NUL bytes: what is compared and measured.
 * @property {boolean} control Whether the value as set holds a control character.
 * @property {string} [cdnKeyName] Set on Google Cloud CDN signing keys: 128-bit, so not held to
 *   the minimum length.
 */

/** C0 controls, DEL and C1 controls. */
function isControlCharacter(code) {
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
}

/** Whether `value` holds a control character; with `allowLineBreaks`, CR and LF are allowed. */
function hasControlCharacter(value, allowLineBreaks) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (allowLineBreaks && (code === 0x0a || code === 0x0d)) continue;
    if (isControlCharacter(code)) return true;
  }
  return false;
}

/** HMAC pads a short key with NUL bytes, so a key and the same key padded with them are one key. */
function withoutTrailingNul(value) {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 0) end--;
  return value.slice(0, end);
}

/**
 * @param {string} key
 * @param {string} raw The value as the config sets it.
 * @param {string} [cdnKeyName]
 * @returns {SecretEntry}
 */
function secretEntry(key, raw, cdnKeyName) {
  const entry = {
    key,
    value: withoutTrailingNul(raw),
    control: hasControlCharacter(raw, PEM_SECRET_KEYS.has(key)),
  };
  return cdnKeyName === undefined ? entry : { ...entry, cdnKeyName };
}

function valueAt(config, path) {
  let node = config;
  for (const part of path) {
    if (node == null || typeof node !== 'object') return undefined;
    node = node[part];
  }
  return node;
}

function asSecret(value) {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Every signing secret the config sets, with its key name. Unset and empty ones are skipped.
 * @returns {SecretEntry[]}
 */
function signingSecretEntries(config) {
  /** @type {SecretEntry[]} */
  const entries = [];
  const add = (path) => {
    const value = asSecret(valueAt(config, path));
    if (value !== undefined) entries.push(secretEntry(path.join('.'), value));
  };
  FIXED_SECRET_PATHS.forEach(add);
  const extensions = valueAt(config, ['app', 'extensions']);
  if (extensions && typeof extensions === 'object') {
    for (const id of Object.keys(extensions)) {
      add(['app', 'extensions', id, ...EXTENSION_INBOUND_EMAIL_SECRET]);
    }
  }
  // Queue stamp secrets that still verify across a rotation, by index
  const previousStamps = valueAt(config, ['api', 'machineTokens', 'previousQueueStampSecrets']);
  if (Array.isArray(previousStamps)) {
    previousStamps.forEach((raw, i) => {
      const value = asSecret(raw);
      if (value === undefined) return;
      entries.push(secretEntry(`api.machineTokens.previousQueueStampSecrets[${i}]`, value));
    });
  }
  const cdn = valueAt(config, ['api', 'privateCDNSigningInfo']);
  if (cdn && typeof cdn === 'object') {
    for (const [host, info] of Object.entries(cdn)) {
      const value = asSecret(valueAt(info, ['key']));
      if (value === undefined) continue;
      const keyName = valueAt(info, ['keyName']);
      entries.push(
        secretEntry(
          `api.privateCDNSigningInfo['${host}'].key`,
          value,
          typeof keyName === 'string' ? keyName : '',
        ),
      );
    }
  }
  TRAILING_SECRET_PATHS.forEach(add);
  return entries;
}

/** The key names of the signing secrets this config sets, in a fixed order. */
export function listSigningSecretKeys(config) {
  return signingSecretEntries(config).map(({ key }) => key);
}

/**
 * One CDN key served on several hosts (the same key name and key under each) is one secret, not
 * a shared one.
 * @param {SecretEntry[]} group
 */
function isOneCdnKey(group) {
  const names = new Set(group.map((entry) => entry.cdnKeyName));
  return group.every((entry) => entry.cdnKeyName !== undefined) && names.size === 1;
}

/** @param {SecretEntry[]} entries */
function sharedGroups(entries) {
  /** @type {Map<string, SecretEntry[]>} */
  const byValue = new Map();
  for (const entry of entries) {
    const group = byValue.get(entry.value);
    if (group) group.push(entry);
    else byValue.set(entry.value, [entry]);
  }
  return [...byValue.values()].filter((group) => group.length > 1 && !isOneCdnKey(group));
}

/** Groups of signing-secret key names that hold the same value. */
export function findSharedSecrets(config) {
  return sharedGroups(signingSecretEntries(config)).map((group) => ({
    keys: group.map(({ key }) => key),
  }));
}

/**
 * Problems with the config's signing secrets, by key name: groups that share a value, secrets
 * that hold a control character, Standard Webhooks secrets whose key is shorter than 32 bytes
 * and format flags that mint without `api.machineTokens` (in every environment), then, unless
 * `environment` is test, ci-test or development, test-only identity keys
 * (`api.platformIdentity.testJwks`), secrets shorter than 32 characters and secrets equal to a
 * sample or test value. Values are compared and measured without trailing NUL bytes. `environment` is the config
 * environment @app-config resolved (`APP_CONFIG_ENV`, else `NODE_ENV`, unless overridden); an
 * unknown or missing one gets every check.
 */
export function findSecretProblems(config, environment, options = {}) {
  const entries = signingSecretEntries(config);
  const problems = sharedGroups(entries).map((group) => ({
    type: 'shared',
    keys: group.map(({ key }) => key),
  }));
  for (const { key, control } of entries) {
    if (control) problems.push({ type: 'control', key });
  }
  for (const { key, value } of entries) {
    if (isWebhookSecretKey(key) && webhookKeyBytes(value) < WEBHOOK_MIN_KEY_BYTES) {
      problems.push({ type: 'weak_key', key });
    }
  }
  problems.push(...machineTokenProblems(config));
  if (isRelaxedSecretEnvironment(environment)) return problems;

  // An inline identity key set trusts whoever holds its private key (the test issuer's
  // is in the repository), so only test, ci-test and development may set one
  if (valueAt(config, ['api', 'platformIdentity', 'testJwks']) != null) {
    problems.push({ type: 'test_keys', key: 'api.platformIdentity.testJwks' });
  }
  // The published test public key, kept as a previous key, verifies what the test key signs
  const previous = valueAt(config, ['api', 'machineTokens', 'previousPublicKeys']);
  if (Array.isArray(previous)) {
    previous.forEach((entry, i) => {
      if (isTestMachinePublicKey(entry?.publicKeyPem)) {
        problems.push({
          type: 'test_keys',
          key: `api.machineTokens.previousPublicKeys[${i}].publicKeyPem`,
        });
      }
    });
  }

  const samples = new Set(options.sampleValues ?? SAMPLE_SECRET_VALUES);
  for (const { key, value, cdnKeyName } of entries) {
    if (cdnKeyName === undefined && value.length < SIGNING_SECRET_MIN_LENGTH) {
      problems.push({ type: 'short', key });
    }
    const testKey = key === 'api.machineTokens.privateKeyPem' && isTestMachineKey(value);
    if (samples.has(value) || testKey) problems.push({ type: 'sample', key });
  }
  return problems;
}

/**
 * Format flags (`api.machineTokenFormats`) whose value mints a scoped machine
 * token, by flag path, in a fixed order: queue, cron, then each job type. Read as the SCMS reads
 * them: only `stamp` / `scoped` mint; anything else is legacy. `inProcess` mints nothing.
 */
function mintingFormatFlags(config) {
  const formats = valueAt(config, ['api', 'machineTokenFormats']);
  if (!formats || typeof formats !== 'object' || Array.isArray(formats)) return [];
  const flags = [];
  if (formats.queue === 'stamp') flags.push('api.machineTokenFormats.queue');
  if (formats.cron === 'scoped') flags.push('api.machineTokenFormats.cron');
  const jobs = formats.jobs;
  if (jobs && typeof jobs === 'object' && !Array.isArray(jobs)) {
    for (const [jobType, format] of Object.entries(jobs)) {
      if (format === 'scoped') flags.push(`api.machineTokenFormats.jobs.${jobType}`);
    }
  }
  return flags;
}

/**
 * A format flag that mints a scoped machine token with no `api.machineTokens` block to mint
 * with: every such job or cron run would fail at its mint. Checked in every environment.
 */
function machineTokenProblems(config) {
  if (valueAt(config, ['api', 'machineTokens']) != null) return [];
  return mintingFormatFlags(config).map((key) => ({ type: 'machine_tokens_missing', key }));
}

function listKeys(keys) {
  if (keys.length <= 2) return keys.join(' and ');
  return `${keys.slice(0, -1).join(', ')} and ${keys[keys.length - 1]}`;
}

/** One problem as a sentence fragment, by key name. */
export function describeSecretProblem(problem) {
  switch (problem.type) {
    case 'shared':
      return `${listKeys(problem.keys)} hold the same value`;
    case 'control':
      return `${problem.key} contains a control character`;
    case 'short':
      return `${problem.key} is shorter than ${SIGNING_SECRET_MIN_LENGTH} characters`;
    case 'weak_key':
      return `${problem.key} decodes to a key shorter than ${WEBHOOK_MIN_KEY_BYTES} bytes`;
    case 'sample':
      return `${problem.key} is a value from the sample or test config`;
    case 'machine_tokens_missing':
      return `${problem.key} mints a scoped machine token but api.machineTokens is not set`;
    case 'test_keys':
      return `${problem.key} is for tests and local runs only (test, ci-test and development)`;
  }
}

/** All problems on one line, by key name. */
export function formatSecretProblems(problems) {
  return problems.map(describeSecretProblem).join('; ');
}
