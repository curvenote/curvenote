/* eslint-disable import/no-extraneous-dependencies */
/**
 * `scripts/check-config-secrets.mjs` loads the app config the way the SCMS
 * build does, prints the signing-secret problems by key name and exits non-zero when there are
 * any. Each case runs the script on a temporary config, never on the real one.
 *
 * The same script also checks a generated `APP_CONFIG.json` (`--config-json`), so a config can
 * be checked before it is pushed. That path runs where the workspace is not installed, so the
 * script and its rules (`scripts/lib/config-secrets.mjs`) import nothing from it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dump, load } from 'js-yaml';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const SCRIPT = path.join(CURVENOTE_ROOT, 'scripts/check-config-secrets.mjs');
const TEST_CONFIG = path.join(CURVENOTE_ROOT, 'platform/scms/.app-config.test.yml');

const SECRETS = {
  jwt: 'jwt-7c1f0a9e5b2d4c8a9f3e6b1d0c7a5e2f',
  handshake: 'hs-4d9b2e7a1c6f3e8b5a0d9c2f7e4b1a6d',
  preview: 'pv-9e2c5b8f1a4d7c0e3b6f9a2d5c8e1b4f',
  queue: 'qc-1a6d3f8c5e2b9a4d7f0c3e6b8a1d5f2c',
  cron: 'cr-8b3e6a1d4f7c2e5b9a0d3f6c1e8b4a7d',
  authCookie: 'ac-2f5c8e1b4a7d0f3c6e9b2a5d8f1c4e7b',
  session: 'ss-6a9d2c5f8b1e4a7d0c3f6b9e2a5d8c1f',
  analytics: 'an-0d3f6c9b2e5a8d1c4f7b0e3a6d9c2f5b',
  relay: 'rl-3c6f9b2e5a8d1c4f7b0e3a6d9c2f5b8e',
  cdnPrv: 'cHJ2LWNkbi1rZXktMDAwMQ==',
  cdnTmp: 'dG1wLWNkbi1rZXktMDAwMg==',
};

function secretsYaml(s: typeof SECRETS) {
  return `auth:
  firebase:
    clientConfig: '{}'
    secretKeyfile: '{}'
api:
  databaseUrl: 'postgresql://user:pass@localhost:5432/db'
  authCookieSecret: '${s.authCookie}'
  sessionSecret: '${s.session}'
  analyticsSecret: '${s.analytics}'
  handshakeSigningSecret: '${s.handshake}'
  queueConsumerSecret: '${s.queue}'
  cron:
    secret: '${s.cron}'
  previewSigningSecret: '${s.preview}'
  jwtSigningSecret: '${s.jwt}'
  checkSASecretKeyfile: '{}'
  converterSASecretKeyfile: '{}'
  storageSASecretKeyfile: '{}'
  privateCDNSigningInfo:
    'prv.scms.test':
      hostname: prv.scms.test
      keyName: prv-key
      key: '${s.cdnPrv}'
    'tmp.scms.test':
      hostname: tmp.scms.test
      keyName: tmp-key
      key: '${s.cdnTmp}'
  propertyPublicKey: not-a-secret
app:
  checks:
    relayApiKey: '${s.relay}'
`;
}

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/**
 * Writes a config for `environment` into a temporary directory: the tracked test config's
 * non-secret part, and a secrets file built from `secrets`.
 */
function writeConfig(
  environment: string,
  secrets: typeof SECRETS,
  opts: { keepTestIdentityKeys?: boolean } = {},
) {
  const dir = mkdtempSync(path.join(tmpdir(), 'check-config-secrets-'));
  dirs.push(dir);
  const target = path.join(dir, `.app-config.${environment}.yml`);
  if (opts.keepTestIdentityKeys) {
    copyFileSync(TEST_CONFIG, target);
  } else {
    // The test config's test identity keys are refused outside test environments
    const config = load(readFileSync(TEST_CONFIG, 'utf8')) as any;
    delete config.api.platformIdentity.testJwks;
    writeFileSync(target, dump(config));
  }
  writeFileSync(path.join(dir, `.app-config.secrets.${environment}.yml`), secretsYaml(secrets));
  return dir;
}

function runScript(dir: string, environment: string) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of ['APP_CONFIG', 'APP_CONFIG_SCHEMA', 'APP_CONFIG_EXTEND', 'APP_CONFIG_CI']) {
    delete env[name];
  }
  env.APP_CONFIG_ENV = environment;
  env.VITE_APP_CONFIG_ENV = environment;
  env.NODE_ENV = environment;
  const result = spawnSync(process.execPath, [SCRIPT, '--dir', dir], {
    env,
    encoding: 'utf8',
    timeout: 60_000,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

function expectNoSecretIn(output: string, values: string[]) {
  for (const value of values) expect(output).not.toContain(value);
}

// Every test here spawns the script, some twice, and each run loads the app config: well past
// vitest's 5 s default on a busy CI runner.
vi.setConfig({ testTimeout: 30_000 });

describe('check-config-secrets.mjs', () => {
  it('exits 0 and says so for a config whose secrets are distinct', () => {
    const dir = writeConfig('production', SECRETS);
    const { status, output } = runScript(dir, 'production');
    expect(output).toMatch(/no problems/i);
    expect(status).toBe(0);
    expectNoSecretIn(output, Object.values(SECRETS));
  });

  it('stops the test config identity keys (testJwks) in production, not in test', () => {
    const prod = runScript(
      writeConfig('production', SECRETS, { keepTestIdentityKeys: true }),
      'production',
    );
    expect(prod.status).not.toBe(0);
    expect(prod.output).toContain('api.platformIdentity.testJwks');
    const test = runScript(writeConfig('test', SECRETS, { keepTestIdentityKeys: true }), 'test');
    expect(test.status).toBe(0);
  });

  it('exits non-zero and names both keys when the preview and handshake secrets are the same', () => {
    const dir = writeConfig('production', { ...SECRETS, preview: SECRETS.handshake });
    const { status, output } = runScript(dir, 'production');
    expect(status).not.toBe(0);
    expect(output).toContain('api.handshakeSigningSecret');
    expect(output).toContain('api.previewSigningSecret');
    expectNoSecretIn(output, Object.values(SECRETS));
  });

  it('stops a shared value in the test environment too', () => {
    const dir = writeConfig('test', { ...SECRETS, cron: SECRETS.queue });
    const { status, output } = runScript(dir, 'test');
    expect(status).not.toBe(0);
    expect(output).toContain('api.queueConsumerSecret');
    expect(output).toContain('api.cron.secret');
    expectNoSecretIn(output, Object.values(SECRETS));
  });

  it('stops a short secret in production, but not in development', () => {
    const short = { ...SECRETS, jwt: 'too-short-jwt-secret' };
    const prod = runScript(writeConfig('production', short), 'production');
    expect(prod.status).not.toBe(0);
    expect(prod.output).toContain('api.jwtSigningSecret');
    expectNoSecretIn(prod.output, Object.values(short));

    const dev = runScript(writeConfig('development', short), 'development');
    expect(dev.output).toMatch(/no problems/i);
    expect(dev.status).toBe(0);
  });

  it('stops the tracked test secrets in production, but passes them in test', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'check-config-secrets-'));
    dirs.push(dir);
    const secrets = readFileSync(
      path.join(CURVENOTE_ROOT, 'platform/scms/.app-config.secrets.test.yml'),
      'utf8',
    );
    for (const environment of ['production', 'test']) {
      copyFileSync(TEST_CONFIG, path.join(dir, `.app-config.${environment}.yml`));
      writeFileSync(path.join(dir, `.app-config.secrets.${environment}.yml`), secrets);
    }
    const prod = runScript(dir, 'production');
    expect(prod.status).not.toBe(0);
    expect(prod.output).toContain('api.jwtSigningSecret');
    expect(prod.output).toMatch(/sample or test config/);

    const test = runScript(dir, 'test');
    expect(test.output).toMatch(/no problems/i);
    expect(test.status).toBe(0);
  });

  it('exits non-zero when there is no config to load', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'check-config-secrets-'));
    dirs.push(dir);
    const { status, output } = runScript(dir, 'production');
    expect(status).not.toBe(0);
    expect(output).toMatch(/could not load/i);
  });
});

describe('through the script: a NUL-padded copy', () => {
  it('stops a config whose preview secret is the handshake secret padded with NUL bytes, naming both keys and no value', () => {
    const dir = writeConfig('production', SECRETS);
    const file = path.join(dir, '.app-config.secrets.production.yml');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(
        `previewSigningSecret: '${SECRETS.preview}'`,
        `previewSigningSecret: "${SECRETS.handshake}\\0\\0"`,
      ),
    );
    const { status, output } = runScript(dir, 'production');
    expect(status).toBe(1);
    expect(output).toContain('api.handshakeSigningSecret');
    expect(output).toContain('api.previewSigningSecret');
    expect(output).toMatch(/control character/);
    expectNoSecretIn(output, Object.values(SECRETS));
  });
});

describe('the deploy path checks the generated APP_CONFIG.json', () => {
  /** The merged config `@app-config/cli create -s --format json` writes. */
  function appConfigJson(s: typeof SECRETS) {
    return {
      name: 'SCMS staging',
      api: {
        url: 'https://scms.test/v1',
        authCookieSecret: s.authCookie,
        sessionSecret: s.session,
        analyticsSecret: s.analytics,
        handshakeSigningSecret: s.handshake,
        queueConsumerSecret: s.queue,
        cron: { secret: s.cron },
        previewSigningSecret: s.preview,
        jwtSigningSecret: s.jwt,
        privateCDNSigningInfo: {
          'prv.scms.test': { hostname: 'prv.scms.test', keyName: 'prv-key', key: s.cdnPrv },
        },
      },
      app: { checks: { relayApiKey: s.relay } },
    };
  }

  /**
   * The script and its rules copied into an empty directory with no node_modules above it, as in
   * a deploy job that has not installed the workspace.
   */
  function isolatedScript() {
    const dir = mkdtempSync(path.join(tmpdir(), 'check-config-secrets-bare-'));
    dirs.push(dir);
    mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
    copyFileSync(SCRIPT, path.join(dir, 'scripts', 'check-config-secrets.mjs'));
    copyFileSync(
      path.join(CURVENOTE_ROOT, 'scripts/lib/config-secrets.mjs'),
      path.join(dir, 'scripts', 'lib', 'config-secrets.mjs'),
    );
    return path.join(dir, 'scripts', 'check-config-secrets.mjs');
  }

  function runJson(config: unknown, args: string[] = []) {
    const dir = mkdtempSync(path.join(tmpdir(), 'check-config-secrets-json-'));
    dirs.push(dir);
    const file = path.join(dir, 'APP_CONFIG.json');
    writeFileSync(file, typeof config === 'string' ? config : JSON.stringify(config));
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const name of ['APP_CONFIG', 'APP_CONFIG_ENV', 'VITE_APP_CONFIG_ENV', 'NODE_ENV', 'ENV']) {
      delete env[name];
    }
    const result = spawnSync(process.execPath, [isolatedScript(), '--config-json', file, ...args], {
      env,
      cwd: dir,
      encoding: 'utf8',
      timeout: 60_000,
    });
    return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
  }

  it('exits 0 on a good config, with no workspace installed', () => {
    const { status, output } = runJson(appConfigJson(SECRETS), ['--environment', 'staging']);
    expect(output).toMatch(/no problems/i);
    expect(output).toContain('environment: staging');
    expect(status).toBe(0);
    expectNoSecretIn(output, Object.values(SECRETS));
  });

  it('exits 1 on a NUL-padded shared pair, naming both keys and no value', () => {
    const padded = `${SECRETS.handshake}\u0000`;
    const { status, output } = runJson(appConfigJson({ ...SECRETS, preview: padded }), [
      '--environment',
      'staging',
    ]);
    expect(status).toBe(1);
    expect(output).toContain('api.handshakeSigningSecret');
    expect(output).toContain('api.previewSigningSecret');
    expectNoSecretIn(output, [...Object.values(SECRETS), padded]);
  });

  it('applies the environment it is given: a short secret stops staging but not development', () => {
    const short = { ...SECRETS, jwt: 'too-short-jwt-secret' };
    expect(runJson(appConfigJson(short), ['--environment', 'staging']).status).toBe(1);
    expect(runJson(appConfigJson(short), ['--environment', 'development']).status).toBe(0);
    // No environment at all gets every check
    expect(runJson(appConfigJson(short)).status).toBe(1);
  });

  it('exits 1 on a file it cannot parse, without quoting it', () => {
    const broken = `{"api":{"jwtSigningSecret":"${SECRETS.jwt}"`;
    const { status, output } = runJson(broken, ['--environment', 'staging']);
    expect(status).toBe(1);
    expect(output).toMatch(/could not read/i);
    expectNoSecretIn(output, Object.values(SECRETS));
  });
});

describe('the SCMS build runs the check', () => {
  const template = JSON.parse(
    readFileSync(path.join(CURVENOTE_ROOT, 'platform/scms/package.template.json'), 'utf8'),
  );

  it('has a script that runs the check from the app directory', () => {
    expect(template.scripts['check:config-secrets']).toBe(
      'node ../../scripts/check-config-secrets.mjs',
    );
  });

  it('runs it at the start of build:prod (the Vercel build), and the build only on success', () => {
    const buildProd: string = template.scripts['build:prod'];
    expect(buildProd.startsWith('bun run check:config-secrets && ')).toBe(true);
    expect(buildProd).toContain('react-router build');
  });
});
