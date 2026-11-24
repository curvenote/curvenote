/* eslint-disable import/no-extraneous-dependencies */
/**
 * A Cloud Run worker proves who it is with a Google-signed identity token. The verifier
 * takes RS256 only, from an allowed issuer, for a configured audience, short-lived and recent,
 * with a verified email that a worker rule lists (and the rule's `sub`, when it names one). The
 * key source is injected: these tests use the test issuer's local key set, and one proves the
 * remote key set path (`createRemoteJWKSet` on Google's URL) with jose's `customFetch`, offline.
 *
 * `platformIdentityConfig` reads `api.platformIdentity`: off (null) unless audiences and workers
 * are both non-empty, and a config error (naming the path, never a value) when it is invalid.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalJWKSet, customFetch } from 'jose';
import {
  PlatformIdentityConfigError,
  defaultIdentityKeySource,
  identityKeySourceFor,
  platformIdentityConfig,
  remoteIdentityKeySource,
  verifyPlatformIdentityToken,
  type PlatformIdentityConfig,
} from '../../src/backend/machine-tokens/index.js';
import {
  TEST_IDENTITY_ISSUER,
  identity,
  identityConfig,
  legacy,
  machine,
  testConfig,
  testIdentityJwks,
} from '../../src/testing/index.js';

const GOOGLE_CERTS = 'https://www.googleapis.com/oauth2/v3/certs';

function config(overrides: Record<string, unknown> = {}) {
  return testConfig({ api: { platformIdentity: identityConfig(overrides) } as any });
}

function cfg(overrides: Record<string, unknown> = {}): PlatformIdentityConfig {
  const read = platformIdentityConfig(config(overrides));
  if (!read) throw new Error('expected platform identity to be on');
  return read;
}

const keys = createLocalJWKSet(testIdentityJwks());

async function verify(token: string, overrides: Record<string, unknown> = {}, now?: number) {
  return verifyPlatformIdentityToken(token, cfg(overrides), { keys, now });
}

describe('verifyPlatformIdentityToken', () => {
  let logged: ReturnType<typeof vi.spyOn>[];
  beforeEach(() => {
    logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => undefined),
    );
  });
  afterEach(() => logged.forEach((spy) => spy.mockRestore()));

  it('accepts a token from a listed service account for an accepted audience', async () => {
    const result = await verify(await identity.token());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.identity.email).toBe(TEST_IDENTITY_ISSUER.workerEmail);
    expect(result.identity.sub).toBe(TEST_IDENTITY_ISSUER.workerSub);
    expect(result.identity.rule.jobTypes).toEqual(['CONVERTER_TASK']);
  });

  it('accepts issuer accounts.google.com as well as https://accounts.google.com', async () => {
    for (const iss of ['https://accounts.google.com', 'accounts.google.com']) {
      expect((await verify(await identity.token({ iss }))).ok, iss).toBe(true);
    }
  });

  it('email compare ignores case', async () => {
    const result = await verify(
      await identity.token({ email: TEST_IDENTITY_ISSUER.workerEmail.toUpperCase() }),
    );
    expect(result.ok).toBe(true);
  });

  it('a rule with no sub accepts any sub for its email', async () => {
    const result = await verify(await identity.token({ sub: '999' }), {
      workers: [{ email: TEST_IDENTITY_ISSUER.workerEmail, jobTypes: ['CONVERTER_TASK'] }],
    });
    expect(result.ok).toBe(true);
  });

  const now = Math.floor(Date.now() / 1000);
  const cases: [string, string, () => Promise<string>][] = [
    ['garbage', 'malformed', async () => 'not-a-token'],
    ['two segments', 'malformed', async () => 'aaa.bbb'],
    ['a header that is not JSON', 'malformed', async () => 'bm90LWpzb24.e30.sig'],
    ['a 9 KiB token', 'malformed', async () => `${await identity.token()}${'a'.repeat(9 * 1024)}`],
    ['an SCMS job token', 'alg', () => machine.jobToken({ id: 'job-1', type: 'CONVERTER_TASK' })],
    ['a legacy handshake', 'alg', async () => legacy.jobToken('job-1', 'CONVERTER_TASK')],
    ['alg none', 'alg', () => identity.token({}, { key: 'none' })],
    [
      'HS256 signed with the RSA public key',
      'alg',
      () => identity.token({}, { key: 'hs256-public-key' }),
    ],
    ['an unknown kid', 'signature', () => identity.token({}, { header: { kid: 'unknown-kid' } })],
    ['another key', 'signature', () => identity.token({}, { key: 'other' })],
    [
      'a tampered payload',
      'signature',
      async () => {
        const [header, , signature] = (await identity.token()).split('.');
        const claims = identity.claims({ email: 'attacker@evil.iam.gserviceaccount.com' });
        return `${header}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${signature}`;
      },
    ],
    ['another issuer', 'iss', () => identity.token({ iss: 'https://evil.example' })],
    [
      "the worker's own push audience",
      'aud',
      () => identity.token({ aud: 'https://converter-abc-uc.a.run.app' }),
    ],
    ['no aud', 'aud', () => identity.token({ aud: undefined })],
    ['an expired token', 'exp', () => identity.token({}, { now: now - 7200 })],
    ['iat 2 minutes ahead', 'iat', () => identity.token({ iat: now + 120, exp: now + 3600 })],
    ['a 2 hour lifetime', 'exp', () => identity.token({ iat: now - 10, exp: now + 7190 })],
    ['email_verified false', 'email', () => identity.token({ email_verified: false })],
    [
      'a user account token with no email',
      'email',
      () => identity.token({ email: undefined, email_verified: undefined }),
    ],
    ['no sub', 'email', () => identity.token({ sub: undefined })],
    [
      'an unlisted email',
      'not_allowed',
      () => identity.token({ email: 'someone-else@other.iam.gserviceaccount.com' }),
    ],
    ['a listed email with a different sub', 'not_allowed', () => identity.token({ sub: '42' })],
  ];

  it.each(cases)('refuses %s with %s', async (_name, failure, make) => {
    const result = await verify(await make());
    expect(result).toEqual({ ok: false, failure });
  });

  it('the verifier writes nothing to the console', async () => {
    await verify(await identity.token());
    await verify(await identity.token({ email: 'x@y.iam.gserviceaccount.com' }));
    await verify('garbage');
    for (const spy of logged) expect(spy).not.toHaveBeenCalled();
  });

  it('a key source that cannot fetch its keys refuses with keys', async () => {
    const failing = (async () => {
      throw new Error('network down');
    }) as unknown as Parameters<typeof verifyPlatformIdentityToken>[2]['keys'];
    const result = await verifyPlatformIdentityToken(await identity.token(), cfg(), {
      keys: failing,
    });
    expect(result).toEqual({ ok: false, failure: 'keys' });
  });
});

describe('identity key sources', () => {
  it('the default key source fetches https://www.googleapis.com/oauth2/v3/certs', async () => {
    const fetched: string[] = [];
    const source = remoteIdentityKeySource(GOOGLE_CERTS, {
      [customFetch]: async (url: string) => {
        fetched.push(String(url));
        return new Response(JSON.stringify(testIdentityJwks()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
    const result = await verifyPlatformIdentityToken(await identity.token(), cfg(), {
      keys: source,
    });
    expect(result.ok).toBe(true);
    expect(fetched).toEqual([GOOGLE_CERTS]);
  });

  it('one key source per jwksUri per process', () => {
    expect(defaultIdentityKeySource(GOOGLE_CERTS)).toBe(defaultIdentityKeySource(GOOGLE_CERTS));
    expect(defaultIdentityKeySource(GOOGLE_CERTS)).not.toBe(
      defaultIdentityKeySource('https://keys.example/certs'),
    );
  });

  it('identityKeySourceFor uses testJwks when set, else the remote set on jwksUri', async () => {
    const local = identityKeySourceFor(cfg());
    const result = await verifyPlatformIdentityToken(await identity.token(), cfg(), {
      keys: local,
    });
    expect(result.ok).toBe(true);
    const remote = cfg({ testJwks: undefined });
    expect(identityKeySourceFor(remote)).toBe(defaultIdentityKeySource(GOOGLE_CERTS));
  });
});

describe('platformIdentityConfig', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('off when absent', () => {
    expect(platformIdentityConfig(testConfig())).toBeNull();
  });

  it('platformIdentityConfig: off when audiences or workers is empty', () => {
    expect(platformIdentityConfig(config({ audiences: [] }))).toBeNull();
    expect(platformIdentityConfig(config({ workers: [] }))).toBeNull();
  });

  it('defaults: Google issuers and Google certs; emails lower-cased', () => {
    const read = cfg({
      testJwks: undefined,
      workers: [{ email: 'Worker@P.iam.gserviceaccount.com', jobTypes: ['CONVERTER_TASK'] }],
    });
    expect(read.issuers).toEqual(['https://accounts.google.com', 'accounts.google.com']);
    expect(read.jwksUri).toBe(GOOGLE_CERTS);
    expect(read.workers[0].email).toBe('worker@p.iam.gserviceaccount.com');
  });

  const invalid: [string, Record<string, unknown>, string][] = [
    ['an http jwksUri', { jwksUri: 'http://keys.example/certs' }, 'api.platformIdentity.jwksUri'],
    [
      'an audience that is not an absolute URL',
      { audiences: ['scms'] },
      'api.platformIdentity.audiences',
    ],
    [
      'a non-.gserviceaccount.com email',
      { workers: [{ email: 'someone@gmail.com', jobTypes: ['CONVERTER_TASK'] }] },
      'api.platformIdentity.workers',
    ],
    [
      'a worker with no job types',
      { workers: [{ email: 'w@p.iam.gserviceaccount.com', jobTypes: [] }] },
      'api.platformIdentity.workers',
    ],
    [
      'a duplicate email',
      {
        workers: [
          { email: 'w@p.iam.gserviceaccount.com', jobTypes: ['CONVERTER_TASK'] },
          { email: 'W@p.iam.gserviceaccount.com', jobTypes: ['CHECK'] },
        ],
      },
      'api.platformIdentity.workers',
    ],
    ['no issuers', { issuers: [] }, 'api.platformIdentity.issuers'],
    [
      'a testJwks key with a private member',
      { testJwks: { keys: [{ ...testIdentityJwks().keys[0], d: 'secret-part' }] } },
      'api.platformIdentity.testJwks',
    ],
    [
      'a testJwks key that is not RSA',
      { testJwks: { keys: [{ kty: 'OKP', crv: 'Ed25519', x: 'abc' }] } },
      'api.platformIdentity.testJwks',
    ],
  ];

  it.each(invalid)('refuses %s, naming the path only', (_name, overrides, path) => {
    let thrown: unknown;
    try {
      platformIdentityConfig(config(overrides));
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(PlatformIdentityConfigError);
    expect((thrown as Error).message).toContain(path);
    expect((thrown as Error).message).not.toContain('secret-part');
    expect((thrown as Error).message).not.toContain('gmail.com');
  });

  it('refuses a job type with no token profile when it is told which types have one', () => {
    const withUnknown = config({
      workers: [{ email: 'w@p.iam.gserviceaccount.com', jobTypes: ['NO_SUCH_TYPE'] }],
    });
    expect(() =>
      platformIdentityConfig(withUnknown, { hasProfile: (t) => t === 'CONVERTER_TASK' }),
    ).toThrow(PlatformIdentityConfigError);
    // Without the profile check (a dispatch that does not know every extension) it reads
    expect(platformIdentityConfig(withUnknown)).not.toBeNull();
  });

  it('refuses testJwks under NODE_ENV=production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => platformIdentityConfig(config())).toThrow(/api\.platformIdentity\.testJwks/);
  });

  it('refuses testJwks outside test, ci-test and development, whatever NODE_ENV says', () => {
    for (const environment of ['staging', 'production', 'preview', undefined]) {
      expect(() => platformIdentityConfig(config(), { environment }), String(environment)).toThrow(
        /api\.platformIdentity\.testJwks/,
      );
    }
    for (const environment of ['test', 'ci-test', 'development']) {
      expect(platformIdentityConfig(config(), { environment }), environment).not.toBeNull();
    }
  });

  it('by default the environment is the config environment the build resolves', () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('VITE_APP_CONFIG_ENV', 'staging');
    expect(() => platformIdentityConfig(config())).toThrow(/api\.platformIdentity\.testJwks/);
    vi.stubEnv('VITE_APP_CONFIG_ENV', '');
    vi.stubEnv('APP_CONFIG_ENV', 'ci-test');
    expect(platformIdentityConfig(config())).not.toBeNull();
  });

  it('with no testJwks any environment reads the block', () => {
    expect(
      platformIdentityConfig(config({ testJwks: undefined }), { environment: 'production' }),
    ).not.toBeNull();
  });
});
