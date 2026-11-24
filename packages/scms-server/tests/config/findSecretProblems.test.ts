/* eslint-disable import/no-extraneous-dependencies */
/**
 * An SCMS build stops when two of its signing secrets hold the same value, when one is
 * shorter than 32 characters, or when one is a value from the sample or test config (the last two
 * only outside `test`, `ci-test` and `development`). The problems name keys, never values.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import {
  SAMPLE_SECRET_VALUES,
  TEST_MACHINE_PUBLIC_KEY_SPKI,
  findSecretProblems,
  isTestMachineKey,
  findSharedSecrets,
  formatSecretProblems,
  listSigningSecretKeys,
} from '../../src/index.js';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

/** Distinct, long, random-looking values that are not in any sample or test config. */
const VALUES = {
  jwt: 'jwt-7c1f0a9e5b2d4c8a9f3e6b1d0c7a5e2f',
  handshake: 'hs-4d9b2e7a1c6f3e8b5a0d9c2f7e4b1a6d',
  preview: 'pv-9e2c5b8f1a4d7c0e3b6f9a2d5c8e1b4f',
  queue: 'qc-1a6d3f8c5e2b9a4d7f0c3e6b8a1d5f2c',
  cron: 'cr-8b3e6a1d4f7c2e5b9a0d3f6c1e8b4a7d',
  authCookie: 'ac-2f5c8e1b4a7d0f3c6e9b2a5d8f1c4e7b',
  session: 'ss-6a9d2c5f8b1e4a7d0c3f6b9e2a5d8c1f',
  relay: 'rl-3c6f9b2e5a8d1c4f7b0e3a6d9c2f5b8e',
  bluesky:
    '-----BEGIN PRIVATE KEY-----\nMIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg\n-----END PRIVATE KEY-----',
  /** Google Cloud CDN keys are 128-bit, so 24 base64 characters. */
  cdnPrv: 'cHJ2LWNkbi1rZXktMDAwMQ==',
  cdnTmp: 'dG1wLWNkbi1rZXktMDAwMg==',
};

const ALL_VALUES = Object.values(VALUES);

function makeConfig(overrides: Partial<typeof VALUES> = {}) {
  const v = { ...VALUES, ...overrides };
  return {
    auth: {
      firebase: { clientConfig: '{}', secretKeyfile: '{}' },
      bluesky: {
        clientId: 'https://scms.test/client',
        redirectUrl: 'https://scms.test/cb',
        privateKeyPem: v.bluesky,
      },
    },
    api: {
      jwtSigningSecret: v.jwt,
      handshakeSigningSecret: v.handshake,
      previewSigningSecret: v.preview,
      queueConsumerSecret: v.queue,
      cron: { secret: v.cron },
      authCookieSecret: v.authCookie,
      sessionSecret: v.session,
      privateCDNSigningInfo: {
        'prv.scms.test': { hostname: 'prv.scms.test', keyName: 'prv-key', key: v.cdnPrv },
        'tmp.scms.test': { hostname: 'tmp.scms.test', keyName: 'tmp-key', key: v.cdnTmp },
      },
      resend: { apiKey: 're_test_key_not_a_signing_secret_0001' },
    },
    app: { checks: { relayBaseUrl: 'https://relay.scms.test', relayApiKey: v.relay } },
  };
}

const PRV_KEY = "api.privateCDNSigningInfo['prv.scms.test'].key";
const TMP_KEY = "api.privateCDNSigningInfo['tmp.scms.test'].key";

function expectNoValueIn(output: unknown, values: string[] = ALL_VALUES) {
  const text = typeof output === 'string' ? output : JSON.stringify(output);
  for (const value of values) expect(text).not.toContain(value);
}

describe('listSigningSecretKeys', () => {
  it('lists every signing or authenticating secret the config sets, in a fixed order', () => {
    expect(listSigningSecretKeys(makeConfig())).toEqual([
      'api.jwtSigningSecret',
      'api.handshakeSigningSecret',
      'api.previewSigningSecret',
      'api.queueConsumerSecret',
      'api.cron.secret',
      'api.authCookieSecret',
      'api.sessionSecret',
      PRV_KEY,
      TMP_KEY,
      'app.checks.relayApiKey',
      'auth.bluesky.privateKeyPem',
    ]);
  });

  it('lists the relay notify signing secret when it is set', () => {
    const config = makeConfig() as any;
    config.app.checks.relayNotifySigningSecret = 'rn-5e8b1d4a7c0f3e6b9d2a5c8f1b4e7a0d';
    expect(listSigningSecretKeys(config)).toContain('app.checks.relayNotifySigningSecret');
    expect(findSecretProblems(config, 'production')).toEqual([]);
  });

  it('reports the relay notify signing secret when it repeats the relay API key', () => {
    const config = makeConfig() as any;
    config.app.checks.relayNotifySigningSecret = VALUES.relay;
    expect(findSecretProblems(config, 'production')).toEqual([
      { type: 'shared', keys: ['app.checks.relayNotifySigningSecret', 'app.checks.relayApiKey'] },
    ]);
  });

  it('leaves out third-party keys such as the Resend API key', () => {
    expect(listSigningSecretKeys(makeConfig())).not.toContain('api.resend.apiKey');
  });
});

describe('findSecretProblems', () => {
  it('finds nothing when every secret is distinct, long and not a sample value', () => {
    expect(findSecretProblems(makeConfig(), 'production')).toEqual([]);
    expect(findSharedSecrets(makeConfig())).toEqual([]);
  });

  it('reports one shared pair by key name', () => {
    const config = makeConfig({ preview: VALUES.handshake });
    const problems = findSecretProblems(config, 'production');
    expect(problems).toEqual([
      { type: 'shared', keys: ['api.handshakeSigningSecret', 'api.previewSigningSecret'] },
    ]);
    expect(findSharedSecrets(config)).toEqual([
      { keys: ['api.handshakeSigningSecret', 'api.previewSigningSecret'] },
    ]);
    expectNoValueIn(problems);
  });

  it('reports three keys sharing one value as one group', () => {
    const config = makeConfig({ preview: VALUES.jwt, cron: VALUES.jwt });
    expect(findSecretProblems(config, 'production')).toEqual([
      {
        type: 'shared',
        keys: ['api.jwtSigningSecret', 'api.previewSigningSecret', 'api.cron.secret'],
      },
    ]);
  });

  it('reports two separate shared groups separately', () => {
    const config = makeConfig({ preview: VALUES.handshake, session: VALUES.authCookie });
    expect(findSecretProblems(config, 'production')).toEqual([
      { type: 'shared', keys: ['api.handshakeSigningSecret', 'api.previewSigningSecret'] },
      { type: 'shared', keys: ['api.authCookieSecret', 'api.sessionSecret'] },
    ]);
  });

  it('reports a shared value in every environment, test and development included', () => {
    const config = makeConfig({ preview: VALUES.handshake });
    for (const env of ['test', 'ci-test', 'development', 'staging', undefined]) {
      expect(findSecretProblems(config, env)).toEqual([
        { type: 'shared', keys: ['api.handshakeSigningSecret', 'api.previewSigningSecret'] },
      ]);
    }
  });

  it('reports a shared value across groups of keys: a CDN key, the relay key and the cookie secrets', () => {
    const config = makeConfig({ cdnTmp: VALUES.jwt, relay: VALUES.session });
    expect(findSecretProblems(config, 'production')).toEqual([
      { type: 'shared', keys: ['api.jwtSigningSecret', TMP_KEY] },
      { type: 'shared', keys: ['api.sessionSecret', 'app.checks.relayApiKey'] },
    ]);
  });

  it('does not count one CDN key served on two hosts (same key name and key) as shared', () => {
    const config = makeConfig();
    config.api.privateCDNSigningInfo['tmp.scms.test'] = {
      hostname: 'tmp.scms.test',
      keyName: 'prv-key',
      key: VALUES.cdnPrv,
    };
    expect(findSecretProblems(config, 'production')).toEqual([]);
  });

  it('reports two CDN key names that hold the same key', () => {
    const config = makeConfig({ cdnTmp: VALUES.cdnPrv });
    expect(findSecretProblems(config, 'production')).toEqual([
      { type: 'shared', keys: [PRV_KEY, TMP_KEY] },
    ]);
  });

  it('reports a secret shorter than 32 characters outside test, ci-test and development', () => {
    const config = makeConfig({ cron: 'short-cron-secret' });
    for (const env of ['production', 'staging', undefined]) {
      expect(findSecretProblems(config, env)).toEqual([{ type: 'short', key: 'api.cron.secret' }]);
    }
    for (const env of ['test', 'ci-test', 'development']) {
      expect(findSecretProblems(config, env)).toEqual([]);
    }
  });

  it('does not hold a CDN key to the 32-character minimum, since Google issues 128-bit keys', () => {
    expect(VALUES.cdnPrv.length).toBeLessThan(32);
    expect(findSecretProblems(makeConfig(), 'production')).toEqual([]);
  });

  it('reports a value from the sample or test config outside test, ci-test and development', () => {
    const sample = SAMPLE_SECRET_VALUES.find((value) => value.length >= 32);
    expect(sample).toBeDefined();
    const config = makeConfig({ jwt: sample });
    for (const env of ['production', 'staging', undefined]) {
      expect(findSecretProblems(config, env)).toEqual([
        { type: 'sample', key: 'api.jwtSigningSecret' },
      ]);
    }
    for (const env of ['test', 'ci-test', 'development']) {
      expect(findSecretProblems(config, env)).toEqual([]);
    }
    expectNoValueIn(findSecretProblems(config, 'production'), [sample!]);
  });

  it("reports the old test value 'qwerty' as both short and a sample value in production", () => {
    const config = makeConfig({ queue: 'qwerty' });
    expect(findSecretProblems(config, 'production')).toEqual([
      { type: 'short', key: 'api.queueConsumerSecret' },
      { type: 'sample', key: 'api.queueConsumerSecret' },
    ]);
  });

  it('skips missing, undefined and empty optional secrets instead of calling them a shared value', () => {
    const config = makeConfig() as any;
    delete config.api.cron;
    config.api.queueConsumerSecret = undefined;
    config.app.checks.relayApiKey = '';
    config.auth.bluesky.privateKeyPem = '';
    config.api.privateCDNSigningInfo = {};
    expect(findSecretProblems(config, 'production')).toEqual([]);
    expect(listSigningSecretKeys(config)).toEqual([
      'api.jwtSigningSecret',
      'api.handshakeSigningSecret',
      'api.previewSigningSecret',
      'api.authCookieSecret',
      'api.sessionSecret',
    ]);
  });

  it('copes with a config that has no api, app or auth section at all', () => {
    expect(findSecretProblems({}, 'production')).toEqual([]);
    expect(findSecretProblems(undefined, 'production')).toEqual([]);
  });

  it('never puts a secret value in the problems or their description', () => {
    const config = makeConfig({
      preview: VALUES.handshake,
      session: VALUES.authCookie,
      cdnTmp: VALUES.jwt,
      cron: 'short-cron-secret',
      queue: 'qwerty',
    });
    const problems = findSecretProblems(config, 'production');
    expect(problems.length).toBeGreaterThan(0);
    const values = [...ALL_VALUES, 'short-cron-secret', 'qwerty'];
    expectNoValueIn(problems, values);
    const line = formatSecretProblems(problems);
    expectNoValueIn(line, values);
    expect(line).toContain('api.handshakeSigningSecret');
    expect(line).toContain('api.previewSigningSecret');
    expect(line).toContain('api.cron.secret');
    expect(line).not.toContain('\n');
  });
});

describe('control characters and NUL padding', () => {
  it('refuses a secret containing a control character, in every environment, naming the key only', () => {
    const bell = `${VALUES.jwt}\u0007`;
    const config = makeConfig({ jwt: bell });
    for (const env of ['production', 'staging', 'test', 'ci-test', 'development', undefined]) {
      expect(findSecretProblems(config, env)).toEqual([
        { type: 'control', key: 'api.jwtSigningSecret' },
      ]);
    }
    const line = formatSecretProblems(findSecretProblems(config, 'production'));
    expect(line).toContain('api.jwtSigningSecret');
    expect(line).toMatch(/control character/);
    expectNoValueIn(line, [VALUES.jwt, bell]);
  });

  it.each([
    ['a NUL in the middle', (v: string) => `${v.slice(0, 8)}\u0000${v.slice(8)}`],
    ['a tab', (v: string) => `${v}\t`],
    ['a newline', (v: string) => `${v}\n`],
    ['an escape', (v: string) => `\u001b${v}`],
    ['a DEL', (v: string) => `${v}\u007f`],
  ])('reports %s as a control character', (_what, change) => {
    expect(findSecretProblems(makeConfig({ session: change(VALUES.session) }), 'test')).toEqual([
      { type: 'control', key: 'api.sessionSecret' },
    ]);
  });

  it('reports a NUL-padded copy of another secret as shared (the same HMAC key), and the padded one as holding a control character', () => {
    const config = makeConfig({ preview: `${VALUES.handshake}\u0000\u0000` });
    const problems = findSecretProblems(config, 'production');
    expect(problems).toEqual([
      { type: 'shared', keys: ['api.handshakeSigningSecret', 'api.previewSigningSecret'] },
      { type: 'control', key: 'api.previewSigningSecret' },
    ]);
    expect(findSharedSecrets(config)).toEqual([
      { keys: ['api.handshakeSigningSecret', 'api.previewSigningSecret'] },
    ]);
    expectNoValueIn(problems);
  });

  it('measures a NUL-padded secret without its padding', () => {
    const padded = `${'a1b2c3d4e5f6a7b8c9d0'}${'\u0000'.repeat(20)}`;
    expect(padded.length).toBeGreaterThanOrEqual(32);
    expect(findSecretProblems(makeConfig({ cron: padded }), 'production')).toEqual([
      { type: 'control', key: 'api.cron.secret' },
      { type: 'short', key: 'api.cron.secret' },
    ]);
  });

  it('compares sample values without NUL padding', () => {
    const sample = SAMPLE_SECRET_VALUES.find((value) => value.length >= 32)!;
    expect(findSecretProblems(makeConfig({ jwt: `${sample}\u0000` }), 'production')).toEqual([
      { type: 'control', key: 'api.jwtSigningSecret' },
      { type: 'sample', key: 'api.jwtSigningSecret' },
    ]);
  });

  it('lets the Bluesky PEM key keep its line breaks, but not other control characters', () => {
    const crlf = VALUES.bluesky.replace(/\n/g, '\r\n');
    expect(findSecretProblems(makeConfig({ bluesky: crlf }), 'production')).toEqual([]);
    expect(
      findSecretProblems(makeConfig({ bluesky: `${VALUES.bluesky}\u0000` }), 'production'),
    ).toEqual([{ type: 'control', key: 'auth.bluesky.privateKeyPem' }]);
  });
});

describe('api.vercel.cron.secret', () => {
  const VERCEL_CRON = 'vc-5e8b1d4a7c0f3e6b9d2a5c8f1e4b7a0d';

  function withVercelCron(value: string, overrides: Partial<typeof VALUES> = {}) {
    const config = makeConfig(overrides) as any;
    config.api.vercel = { cron: { secret: value } };
    return config;
  }

  it('is checked when present, listed after api.cron.secret', () => {
    const keys = listSigningSecretKeys(withVercelCron(VERCEL_CRON));
    expect(keys).toContain('api.vercel.cron.secret');
    expect(keys.indexOf('api.vercel.cron.secret')).toBe(keys.indexOf('api.cron.secret') + 1);
    expect(findSecretProblems(withVercelCron(VERCEL_CRON), 'production')).toEqual([]);
  });

  it('is not listed when absent', () => {
    expect(listSigningSecretKeys(makeConfig())).not.toContain('api.vercel.cron.secret');
  });

  it('reports it shared with another secret, short, or holding a control character', () => {
    expect(findSecretProblems(withVercelCron(VALUES.cron), 'production')).toEqual([
      { type: 'shared', keys: ['api.cron.secret', 'api.vercel.cron.secret'] },
    ]);
    expect(findSecretProblems(withVercelCron('short-vercel-cron'), 'production')).toEqual([
      { type: 'short', key: 'api.vercel.cron.secret' },
    ]);
    expect(findSecretProblems(withVercelCron(`${VERCEL_CRON}\u0000`), 'test')).toEqual([
      { type: 'control', key: 'api.vercel.cron.secret' },
    ]);
  });

  it('is not one of the schema’s required api keys', () => {
    const schema = load(readFileSync(`${CURVENOTE_ROOT}.app-config.schema.yml`, 'utf8')) as any;
    expect(schema.properties.api.required).not.toContain('vercel');
  });
});

describe('the tracked sample and test configs', () => {
  const read = (rel: string) => load(readFileSync(`${CURVENOTE_ROOT}${rel}`, 'utf8')) as any;
  const sample = read('.app-config.sample.yml');
  const testConfig = read('platform/scms/.app-config.test.yml');
  const testSecrets = read('platform/scms/.app-config.secrets.test.yml');
  const merged = {
    ...testConfig,
    auth: { ...testConfig.auth, ...testSecrets.auth },
    api: { ...testConfig.api, ...testSecrets.api },
    app: {
      ...testConfig.app,
      ...testSecrets.app,
      checks: { ...testConfig.app?.checks, ...testSecrets.app?.checks },
    },
  };

  it('give each checked secret its own value', () => {
    expect(findSharedSecrets(merged)).toEqual([]);
    expect(findSecretProblems(merged, 'test')).toEqual([]);
  });

  it('use secrets at least 32 characters long (apart from the CDN keys)', () => {
    const problems = findSecretProblems(merged, 'production');
    expect(problems.filter((p) => p.type === 'short')).toEqual([]);
  });

  it('are listed as sample values, so a deploy that copies them stops', () => {
    const problems = findSecretProblems(merged, 'production');
    // And the test identity issuer's keys
    expect(problems).toEqual([
      { type: 'test_keys', key: 'api.platformIdentity.testJwks' },
      ...listSigningSecretKeys(merged).map((key) => ({ type: 'sample', key })),
    ]);
    expect(listSigningSecretKeys(merged).length).toBeGreaterThanOrEqual(9);
  });

  it('use different issuers for preview and handshake tokens', () => {
    expect(testConfig.api.previewIssuer).toBeTruthy();
    expect(testConfig.api.handshakeIssuer).toBeTruthy();
    expect(testConfig.api.handshakeIssuer).not.toEqual(testConfig.api.previewIssuer);
    expect(sample.api.handshakeIssuer).not.toEqual(sample.api.previewIssuer);
  });
});

describe('the machine token secrets', () => {
  /** A fresh Ed25519 PKCS#8 key, made for this test only. */
  const MACHINE_PEM =
    '-----BEGIN PRIVATE KEY-----\nMC4CAQAwBQYDK2VwBCIEIEj0tYbH7rC0Pq3p1n8yq2g8Vw0Y3o1hQf7u9mXc4kZq\n-----END PRIVATE KEY-----\n';
  const STAMP = 'qs-7d0a3c6f9b2e5a8d1c4f7b0e3a6d9c2f';

  function withMachineTokens(
    machineTokens: Record<string, unknown>,
    overrides: Partial<typeof VALUES> = {},
  ) {
    const config = makeConfig(overrides) as any;
    config.api.machineTokens = { kid: 'k-1', ...machineTokens };
    return config;
  }

  it('lists api.machineTokens.privateKeyPem and api.machineTokens.queueStampSecret after the other api secrets', () => {
    const keys = listSigningSecretKeys(
      withMachineTokens({ privateKeyPem: MACHINE_PEM, queueStampSecret: STAMP }),
    );
    expect(keys.slice(keys.indexOf('api.sessionSecret') + 1, keys.indexOf(PRV_KEY))).toEqual([
      'api.machineTokens.privateKeyPem',
      'api.machineTokens.queueStampSecret',
    ]);
    expect(
      findSecretProblems(
        withMachineTokens({ privateKeyPem: MACHINE_PEM, queueStampSecret: STAMP }),
        'production',
      ),
    ).toEqual([]);
  });

  it('machineTokens.queueStampSecret sharing a value with handshakeSigningSecret is reported', () => {
    const config = withMachineTokens({ queueStampSecret: VALUES.handshake });
    const problems = findSecretProblems(config, 'production');
    expect(problems).toEqual([
      {
        type: 'shared',
        keys: ['api.handshakeSigningSecret', 'api.machineTokens.queueStampSecret'],
      },
    ]);
    expectNoValueIn(problems);
    for (const env of ['test', 'ci-test', 'development']) {
      expect(findSecretProblems(config, env)).toEqual(problems);
    }
  });

  it('a short queueStampSecret is reported outside test', () => {
    const config = withMachineTokens({ queueStampSecret: 'short-stamp' });
    expect(findSecretProblems(config, 'production')).toEqual([
      { type: 'short', key: 'api.machineTokens.queueStampSecret' },
    ]);
    expect(findSecretProblems(config, 'test')).toEqual([]);
  });

  it('the test PEM is a sample value outside test', () => {
    const secrets = load(
      readFileSync(`${CURVENOTE_ROOT}platform/scms/.app-config.secrets.test.yml`, 'utf8'),
    ) as any;
    const pem = secrets.api.machineTokens.privateKeyPem as string;
    expect(pem).toMatch(/^-----BEGIN PRIVATE KEY-----\n/);
    expect(SAMPLE_SECRET_VALUES).toContain(pem);
    expect(SAMPLE_SECRET_VALUES).toContain(secrets.api.machineTokens.queueStampSecret);
    const config = withMachineTokens({ privateKeyPem: pem, queueStampSecret: STAMP });
    expect(findSecretProblems(config, 'production')).toEqual([
      { type: 'sample', key: 'api.machineTokens.privateKeyPem' },
    ]);
    expect(findSecretProblems(config, 'test')).toEqual([]);
    expectNoValueIn(findSecretProblems(config, 'production'), [pem]);
  });

  it('the published test public key in previousPublicKeys is reported outside test, in any PEM encoding', () => {
    const testPublic = `-----BEGIN PUBLIC KEY-----\n${TEST_MACHINE_PUBLIC_KEY_SPKI}\n-----END PUBLIC KEY-----\n`;
    const fresh = generateKeyPairSync('ed25519')
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString();
    for (const pem of [testPublic, testPublic.replace(/\n/g, '\r\n'), `  ${testPublic.trim()}`]) {
      const config = withMachineTokens({
        privateKeyPem: MACHINE_PEM,
        queueStampSecret: STAMP,
        previousPublicKeys: [
          { kid: 'retired', publicKeyPem: fresh },
          { kid: 'test', publicKeyPem: pem },
        ],
      });
      expect(findSecretProblems(config, 'production')).toEqual([
        { type: 'test_keys', key: 'api.machineTokens.previousPublicKeys[1].publicKeyPem' },
      ]);
      expect(findSecretProblems(config, undefined)).toHaveLength(1);
      for (const env of ['test', 'ci-test', 'development']) {
        expect(findSecretProblems(config, env), env).toEqual([]);
      }
      expectNoValueIn(findSecretProblems(config, 'production'), [pem.trim()]);
    }
  });

  it('the test key is caught by its public key in any PEM encoding outside test', () => {
    const secrets = load(
      readFileSync(`${CURVENOTE_ROOT}platform/scms/.app-config.secrets.test.yml`, 'utf8'),
    ) as any;
    const pem = secrets.api.machineTokens.privateKeyPem as string;
    const der = createPrivateKey(pem).export({ type: 'pkcs8', format: 'der' }).toString('base64');
    const variants: Record<string, string> = {
      'YAML |- (no trailing newline)': pem.trimEnd(),
      CRLF: pem.replace(/\n/g, '\r\n'),
      'indented lines': pem
        .split('\n')
        .map((line) => (line ? `  ${line}` : line))
        .join('\n'),
      're-encoded on one line': `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----`,
    };
    expect(TEST_MACHINE_PUBLIC_KEY_SPKI).toMatch(/^[A-Za-z0-9+/]+=*$/);
    for (const [name, variant] of Object.entries(variants)) {
      const config = withMachineTokens({ privateKeyPem: variant, queueStampSecret: STAMP });
      expect(isTestMachineKey(variant), name).toBe(true);
      expect(findSecretProblems(config, 'production'), name).toEqual([
        { type: 'sample', key: 'api.machineTokens.privateKeyPem' },
      ]);
      expect(findSecretProblems(config, 'test'), name).toEqual([]);
    }
    const fresh = generateKeyPairSync('ed25519')
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    expect(isTestMachineKey(fresh)).toBe(false);
    expect(isTestMachineKey('not a key')).toBe(false);
  });

  it("a PEM's line breaks are not control characters", () => {
    const crlf = MACHINE_PEM.replace(/\n/g, '\r\n');
    for (const pem of [MACHINE_PEM, crlf]) {
      expect(
        findSecretProblems(
          withMachineTokens({ privateKeyPem: pem, queueStampSecret: STAMP }),
          'production',
        ),
      ).toEqual([]);
    }
    expect(
      findSecretProblems(
        withMachineTokens({ privateKeyPem: `${MACHINE_PEM}\u0007`, queueStampSecret: STAMP }),
        'production',
      ),
    ).toEqual([{ type: 'control', key: 'api.machineTokens.privateKeyPem' }]);
  });

  it('the queue stamp secret may not hold a line break', () => {
    expect(
      findSecretProblems(withMachineTokens({ queueStampSecret: `${STAMP}\n` }), 'production'),
    ).toEqual([{ type: 'control', key: 'api.machineTokens.queueStampSecret' }]);
  });

  // Queue stamp secrets that still verify across a rotation
  const PREVIOUS = [
    'qs-old-1-0a3c6f9b2e5a8d1c4f7b0e3a6d9c2f',
    'qs-old-2-9b2e5a8d1c4f7b0e3a6d9c2f0a3c',
  ];

  it('listSigningSecretKeys names each previous stamp secret by index', () => {
    const keys = listSigningSecretKeys(
      withMachineTokens({
        privateKeyPem: MACHINE_PEM,
        queueStampSecret: STAMP,
        previousQueueStampSecrets: PREVIOUS,
      }),
    );
    expect(keys.slice(keys.indexOf('api.sessionSecret') + 1, keys.indexOf(PRV_KEY))).toEqual([
      'api.machineTokens.privateKeyPem',
      'api.machineTokens.queueStampSecret',
      'api.machineTokens.previousQueueStampSecrets[0]',
      'api.machineTokens.previousQueueStampSecrets[1]',
    ]);
    expect(
      findSecretProblems(
        withMachineTokens({
          privateKeyPem: MACHINE_PEM,
          queueStampSecret: STAMP,
          previousQueueStampSecrets: PREVIOUS,
        }),
        'production',
      ),
    ).toEqual([]);
  });

  it('a previousQueueStampSecrets entry sharing a value with handshakeSigningSecret is reported', () => {
    const config = withMachineTokens({
      queueStampSecret: STAMP,
      previousQueueStampSecrets: [PREVIOUS[0], VALUES.handshake],
    });
    const problems = findSecretProblems(config, 'production');
    expect(problems).toEqual([
      {
        type: 'shared',
        keys: ['api.handshakeSigningSecret', 'api.machineTokens.previousQueueStampSecrets[1]'],
      },
    ]);
    expectNoValueIn(problems);
    expect(findSecretProblems(config, 'test')).toEqual(problems);
  });

  it('a previous stamp secret equal to the current one, or short, is reported', () => {
    expect(
      findSecretProblems(
        withMachineTokens({ queueStampSecret: STAMP, previousQueueStampSecrets: [STAMP] }),
        'production',
      ),
    ).toEqual([
      {
        type: 'shared',
        keys: [
          'api.machineTokens.queueStampSecret',
          'api.machineTokens.previousQueueStampSecrets[0]',
        ],
      },
    ]);
    expect(
      findSecretProblems(
        withMachineTokens({ queueStampSecret: STAMP, previousQueueStampSecrets: ['short'] }),
        'production',
      ),
    ).toEqual([{ type: 'short', key: 'api.machineTokens.previousQueueStampSecrets[0]' }]);
  });
});

/**
 * A format flag that mints a new token needs `api.machineTokens`. A
 * non-`legacy` flag without the block is a problem in every environment: the build stops rather
 * than every queued job failing at its first mint. The problem names the flag path, never a value.
 */
describe('a format flag other than legacy needs api.machineTokens', () => {
  function withFormats(machineTokenFormats: Record<string, unknown>, machineTokens = false) {
    const config = makeConfig() as any;
    config.api.machineTokenFormats = machineTokenFormats;
    if (machineTokens) {
      config.api.machineTokens = {
        kid: 'k-1',
        privateKeyPem:
          '-----BEGIN PRIVATE KEY-----\nMC4CAQAwBQYDK2VwBCIEIEj0tYbH7rC0Pq3p1n8yq2g8Vw0Y3o1hQf7u9mXc4kZq\n-----END PRIVATE KEY-----\n',
        queueStampSecret: 'qs-7d0a3c6f9b2e5a8d1c4f7b0e3a6d9c2f',
      };
    }
    return config;
  }

  it('queue: stamp without api.machineTokens is a problem', () => {
    for (const env of ['production', 'test', 'ci-test', 'development', undefined]) {
      const problems = findSecretProblems(withFormats({ queue: 'stamp' }), env);
      expect(problems).toEqual([
        { type: 'machine_tokens_missing', key: 'api.machineTokenFormats.queue' },
      ]);
    }
    expect(formatSecretProblems(findSecretProblems(withFormats({ queue: 'stamp' }), 'test'))).toBe(
      'api.machineTokenFormats.queue mints a scoped machine token but api.machineTokens is not set',
    );
  });

  it('cron: scoped without api.machineTokens is a problem', () => {
    expect(findSecretProblems(withFormats({ cron: 'scoped' }), 'production')).toEqual([
      { type: 'machine_tokens_missing', key: 'api.machineTokenFormats.cron' },
    ]);
  });

  it('jobs.CONVERTER_TASK: scoped without api.machineTokens is a problem', () => {
    const config = withFormats({ jobs: { CONVERTER_TASK: 'scoped', CHECK: 'legacy' } });
    expect(findSecretProblems(config, 'production')).toEqual([
      { type: 'machine_tokens_missing', key: 'api.machineTokenFormats.jobs.CONVERTER_TASK' },
    ]);
  });

  it('every flag that mints is named, in a fixed order', () => {
    const config = withFormats({
      jobs: { TEST_WORKER: 'scoped' },
      cron: 'scoped',
      queue: 'stamp',
    });
    expect(findSecretProblems(config, 'production').map((p: any) => p.key)).toEqual([
      'api.machineTokenFormats.queue',
      'api.machineTokenFormats.cron',
      'api.machineTokenFormats.jobs.TEST_WORKER',
    ]);
  });

  it('inProcess: recheck needs no keys', () => {
    expect(findSecretProblems(withFormats({ inProcess: 'recheck' }), 'production')).toEqual([]);
  });

  it('all legacy and no keys is fine', () => {
    const config = withFormats({ queue: 'legacy', cron: 'legacy', jobs: { CHECK: 'legacy' } });
    expect(findSecretProblems(config, 'production')).toEqual([]);
    expect(findSecretProblems(makeConfig(), 'production')).toEqual([]);
  });

  it('a non-legacy flag with api.machineTokens set is fine', () => {
    const config = withFormats(
      { queue: 'stamp', cron: 'scoped', jobs: { CONVERTER_TASK: 'scoped' } },
      true,
    );
    expect(findSecretProblems(config, 'production')).toEqual([]);
  });
});

/**
 * `api.platformIdentity.testJwks` trusts an inline key set instead of Google's. It is
 * for tests and local runs: the build stops a config that sets it outside test, ci-test and
 * development, so the test issuer's key can never sign for a deployment.
 */
describe('api.platformIdentity.testJwks', () => {
  const testJwks = { keys: [{ kty: 'RSA', n: 'abc', e: 'AQAB', kid: 'k', alg: 'RS256' }] };

  function withIdentity(platformIdentity: Record<string, unknown>) {
    const config = makeConfig() as any;
    config.api.platformIdentity = platformIdentity;
    return config;
  }

  it('is a problem outside test, ci-test and development, named by key', () => {
    const config = withIdentity({ audiences: ['https://scms.test/v1'], testJwks });
    const problems = findSecretProblems(config, 'production');
    expect(problems).toEqual([{ type: 'test_keys', key: 'api.platformIdentity.testJwks' }]);
    expect(formatSecretProblems(problems)).toContain('api.platformIdentity.testJwks');
    expect(formatSecretProblems(problems)).not.toContain('abc');
    for (const env of ['test', 'ci-test', 'development']) {
      expect(findSecretProblems(config, env)).toEqual([]);
    }
  });

  it('is not a problem when absent, or with Google keys only', () => {
    expect(
      findSecretProblems(withIdentity({ audiences: ['https://scms.test/v1'] }), 'production'),
    ).toEqual([]);
    expect(findSecretProblems(makeConfig(), 'production')).toEqual([]);
  });
});

// A relay signing secret is used as its decoded key (base64 after whsec_); a key shorter than
// 32 bytes lets anyone forge a signature, so it is a problem in every environment
describe('the relay signing secret is measured by its decoded key', () => {
  it.each([
    ['whsec_ alone', 'whsec_'],
    ['whsec_ and text that is not base64', 'whsec_!!!!****!!!!****!!!!****!!!!****!!'],
    ['whsec_ and a 24-byte key', `whsec_${Buffer.alloc(24, 3).toString('base64')}`],
  ])('%s is a weak_key problem, in development as in production', (_name, secret) => {
    for (const environment of ['development', 'production']) {
      const config = makeConfig();
      config.app.checks.relayNotifySigningSecret = secret;
      expect(findSecretProblems(config, environment)).toContainEqual({
        type: 'weak_key',
        key: 'app.checks.relayNotifySigningSecret',
      });
    }
  });

  it('a whsec_ secret with a 32-byte key, or a long plain secret, is fine', () => {
    for (const secret of [
      `whsec_${Buffer.alloc(32, 3).toString('base64')}`,
      'rn-5e8b1d4a7c0f3e6b9d2a5c8f1b4e7a0d',
    ]) {
      const config = makeConfig();
      config.app.checks.relayNotifySigningSecret = secret;
      expect(findSecretProblems(config, 'production')).toEqual([]);
    }
  });
});

// The relay's previous signing secret, kept while it is rotated, is a signing secret too
describe('app.checks.relayNotifySigningSecretPrevious', () => {
  it('is listed, may not share a value, and is measured by its decoded key', () => {
    const config = makeConfig();
    config.app.checks.relayNotifySigningSecret = 'rn-5e8b1d4a7c0f3e6b9d2a5c8f1b4e7a0d';
    config.app.checks.relayNotifySigningSecretPrevious = 'rp-1c4f7a0d3e6b9c2f5a8d1e4b7c0a3f6e';
    expect(listSigningSecretKeys(config)).toContain('app.checks.relayNotifySigningSecretPrevious');
    expect(findSecretProblems(config, 'production')).toEqual([]);
    config.app.checks.relayNotifySigningSecretPrevious = 'whsec_';
    expect(findSecretProblems(config, 'development')).toContainEqual({
      type: 'weak_key',
      key: 'app.checks.relayNotifySigningSecretPrevious',
    });
  });
});

// The notify capability is derived with api.notifyCapabilitySecret, a signing secret
describe('api.notifyCapabilitySecret', () => {
  it('is listed, may not share a value, and is held to the minimum length outside test', () => {
    const config = makeConfig();
    (config.api as Record<string, unknown>).notifyCapabilitySecret =
      'nc-3b6e9a2d5f8c1b4e7a0d3f6c9b2e5a8d';
    expect(listSigningSecretKeys(config)).toContain('api.notifyCapabilitySecret');
    expect(findSecretProblems(config, 'production')).toEqual([]);
    (config.api as Record<string, unknown>).notifyCapabilitySecret = 'too-short';
    expect(findSecretProblems(config, 'production')).toContainEqual({
      type: 'short',
      key: 'api.notifyCapabilitySecret',
    });
    (config.api as Record<string, unknown>).notifyCapabilitySecret = VALUES.jwt;
    expect(findSecretProblems(config, 'production')).toContainEqual({
      type: 'shared',
      keys: ['api.jwtSigningSecret', 'api.notifyCapabilitySecret'],
    });
  });
});

// An extension's inbound email hook checks a Standard Webhooks signature with
// app.extensions.<id>.inboundEmail.signingSecret, a signing secret
describe('app.extensions.<id>.inboundEmail.signingSecret', () => {
  const KEY = 'app.extensions.test-ext.inboundEmail.signingSecret';
  const withInboundEmail = (signingSecret: string) => {
    const config = makeConfig() as ReturnType<typeof makeConfig> & { app: Record<string, any> };
    config.app.extensions = {
      'test-ext': { inboundEmail: { signingSecret } },
      'other-ext': { inboundEmail: { password: 'not-a-signing-secret' } },
    };
    return config;
  };

  it('is listed, may not share a value, and is measured by its decoded key', () => {
    const config = withInboundEmail('pe-6c9f2b5e8a1d4c7f0b3e6a9d2c5f8b1e');
    expect(listSigningSecretKeys(config)).toContain(KEY);
    expect(findSecretProblems(config, 'production')).toEqual([]);
    expect(findSecretProblems(withInboundEmail(VALUES.jwt), 'production')).toContainEqual({
      type: 'shared',
      keys: ['api.jwtSigningSecret', KEY],
    });
    expect(findSecretProblems(withInboundEmail('whsec_'), 'development')).toContainEqual({
      type: 'weak_key',
      key: KEY,
    });
  });

  it('never appears in what the check returns', () => {
    const secret = 'pe-1b4e7a0d3f6c9b2e5a8d1c4f7b0e3a6d';
    const config = withInboundEmail(secret);
    expectNoValueIn(findSecretProblems(withInboundEmail(VALUES.jwt), 'production'), [VALUES.jwt]);
    expectNoValueIn(listSigningSecretKeys(config), [secret]);
  });
});
