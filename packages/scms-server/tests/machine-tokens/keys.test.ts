/**
 * `loadMachineTokenKeys` reads `api.machineTokens`. Absent, nothing can be minted or
 * verified; set, it must name an Ed25519 key, an issuer no older verifier claims, and a queue
 * stamp secret of its own. Errors name config paths, never values.
 */
import { describe, expect, it } from 'vitest';
import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { loadMachineTokenKeys, verifyJobToken } from '../../src/backend/machine-tokens/index.js';
import {
  TEST_MACHINE_KEYS,
  TEST_SECRETS,
  caught,
  jobRow,
  machine,
  memoryJobLookup,
  testConfig,
} from '../../src/testing/index.js';

function pem(type: 'rsa' | 'ec' | 'ed25519') {
  const pair =
    type === 'rsa'
      ? generateKeyPairSync('rsa', { modulusLength: 2048 })
      : type === 'ec'
        ? generateKeyPairSync('ec', { namedCurve: 'P-256' })
        : generateKeyPairSync('ed25519');
  return {
    privateKeyPem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
}

async function errorFrom(config: AppConfig): Promise<Error> {
  const thrown = await caught(() => loadMachineTokenKeys(config));
  expect(thrown, 'expected loadMachineTokenKeys to reject').toBeInstanceOf(Error);
  return thrown as Error;
}

describe('loadMachineTokenKeys', () => {
  it('absent config → null', async () => {
    expect(await loadMachineTokenKeys(testConfig({ api: { machineTokens: undefined } }))).toBe(
      null,
    );
  });

  it('loads the test PEM and derives the public key', async () => {
    const keys = await loadMachineTokenKeys(testConfig());
    expect(keys).not.toBeNull();
    expect(keys!.kid).toBe(TEST_MACHINE_KEYS.kid);
    expect(keys!.issuer).toBe(TEST_MACHINE_KEYS.issuer);
    expect(keys!.audience).toBe(TEST_MACHINE_KEYS.audience);
    expect(keys!.privateKey.algorithm.name).toMatch(/^(Ed25519|EdDSA)$/);
    expect([...keys!.verifyKeys.keys()]).toEqual([TEST_MACHINE_KEYS.kid]);
    expect(new TextDecoder().decode(keys!.queueStampKey)).toBe(TEST_MACHINE_KEYS.queueStampSecret);
    // A token it mints verifies with the derived public key.
    const token = await machine.jobToken({ id: 'job-1', type: 'CONVERTER_TASK' });
    const result = await verifyJobToken(token, keys!, {
      jobs: memoryJobLookup([jobRow({ id: 'job-1' })]),
    });
    expect(result.ok).toBe(true);
  });

  it('issuer and audience default to api.url', async () => {
    const keys = await loadMachineTokenKeys(
      testConfig({
        api: {
          url: 'https://scms.test/api',
          machineTokens: { issuer: undefined, audience: undefined },
        },
      }),
    );
    expect(keys!.issuer).toBe('https://scms.test/api');
    expect(keys!.audience).toBe('https://scms.test/api');
  });

  it('caches the keys per config object', async () => {
    const config = testConfig();
    expect(await loadMachineTokenKeys(config)).toBe(await loadMachineTokenKeys(config));
  });

  it.each([
    ['kid', { kid: undefined }],
    ['privateKeyPem', { privateKeyPem: undefined }],
    ['queueStampSecret', { queueStampSecret: undefined }],
  ])('a missing %s is refused naming its path', async (key, machineTokens) => {
    const error = await errorFrom(testConfig({ api: { machineTokens } }));
    expect(error.message).toContain(`api.machineTokens.${key}`);
  });

  it('a kid outside [A-Za-z0-9._-]{1,64} is refused', async () => {
    const error = await errorFrom(testConfig({ api: { machineTokens: { kid: 'bad kid/1' } } }));
    expect(error.message).toContain('api.machineTokens.kid');
  });

  it('an RSA or P-256 key is refused naming api.machineTokens.privateKeyPem', async () => {
    for (const type of ['rsa', 'ec'] as const) {
      const { privateKeyPem } = pem(type);
      const error = await errorFrom(testConfig({ api: { machineTokens: { privateKeyPem } } }));
      expect(error.message).toContain('api.machineTokens.privateKeyPem');
      expect(error.message).not.toContain(privateKeyPem);
    }
  });

  it('a PEM that is not a key at all is refused naming api.machineTokens.privateKeyPem', async () => {
    const error = await errorFrom(
      testConfig({ api: { machineTokens: { privateKeyPem: 'not a pem at all' } } }),
    );
    expect(error.message).toContain('api.machineTokens.privateKeyPem');
    expect(error.message).not.toContain('not a pem at all');
  });

  it('issuer equal to the handshake issuer, the preview issuer, or ending in /tokens/session is refused', async () => {
    for (const issuer of [
      TEST_SECRETS.handshakeIssuer,
      TEST_SECRETS.previewIssuer,
      'https://scms.test/v1/tokens/session',
      'https://scms.test/v1/tokens/user',
    ]) {
      const error = await errorFrom(testConfig({ api: { machineTokens: { issuer } } }));
      expect(error.message).toContain('api.machineTokens.issuer');
    }
  });

  it('queueStampSecret equal to handshakeSigningSecret is refused', async () => {
    const error = await errorFrom(
      testConfig({ api: { machineTokens: { queueStampSecret: TEST_SECRETS.handshakeSecret } } }),
    );
    expect(error.message).toContain('api.machineTokens.queueStampSecret');
    expect(error.message).toContain('api.handshakeSigningSecret');
    expect(error.message).not.toContain(TEST_SECRETS.handshakeSecret);
  });

  it('queueStampSecret equal to any other signing secret is refused', async () => {
    for (const [path, api] of [
      ['api.jwtSigningSecret', { jwtSigningSecret: 'shared-secret-value-0123456789abcdef' }],
      [
        'api.previewSigningSecret',
        { previewSigningSecret: 'shared-secret-value-0123456789abcdef' },
      ],
      ['api.queueConsumerSecret', { queueConsumerSecret: 'shared-secret-value-0123456789abcdef' }],
      ['api.cron.secret', { cron: { secret: 'shared-secret-value-0123456789abcdef' } }],
    ] as const) {
      const error = await errorFrom(
        testConfig({
          api: {
            ...api,
            machineTokens: { queueStampSecret: 'shared-secret-value-0123456789abcdef' },
          } as any,
        }),
      );
      expect(error.message).toContain(path);
    }
  });

  it('queueStampSecret equal to the relay notify signing secret is refused', async () => {
    const shared = 'shared-relay-notify-value-0123456789abcdef';
    const error = await errorFrom(
      testConfig({
        app: { checks: { relayNotifySigningSecret: shared } },
        api: { machineTokens: { queueStampSecret: shared } },
      } as any),
    );
    expect(error.message).toContain('api.machineTokens.queueStampSecret');
    expect(error.message).toContain('app.checks.relayNotifySigningSecret');
    expect(error.message).not.toContain(shared);
  });

  it('a queueStampSecret shorter than 32 characters is refused, in every environment', async () => {
    const error = await errorFrom(
      testConfig({ api: { machineTokens: { queueStampSecret: 'x'.repeat(31) } } }),
    );
    expect(error.message).toContain('api.machineTokens.queueStampSecret');
    expect(error.message).toContain('32');
  });

  it('a queueStampSecret equal to a private CDN signing key is refused', async () => {
    const shared = 'shared-cdn-key-value-0123456789abcdef';
    const error = await errorFrom(
      testConfig({
        api: {
          privateCDNSigningInfo: {
            'prv.scms.test': { hostname: 'prv.scms.test', keyName: 'prv', key: shared },
          },
          machineTokens: { queueStampSecret: shared },
        } as any,
      }),
    );
    expect(error.message).toContain('api.machineTokens.queueStampSecret');
    expect(error.message).toContain("api.privateCDNSigningInfo['prv.scms.test'].key");
    expect(error.message).not.toContain(shared);
  });

  it('a privateKeyPem equal to another signing secret is refused', async () => {
    const shared = pem('ed25519').privateKeyPem;
    const error = await errorFrom(
      testConfig({
        api: { handshakeSigningSecret: shared, machineTokens: { privateKeyPem: shared } },
      }),
    );
    expect(error.message).toContain('api.machineTokens.privateKeyPem');
    expect(error.message).toContain('api.handshakeSigningSecret');
    expect(error.message).not.toContain(shared);
  });

  describe('the published test key', () => {
    const variants = () => {
      const pem = TEST_MACHINE_KEYS.privateKeyPem;
      const der = createPrivateKey(pem).export({ type: 'pkcs8', format: 'der' }).toString('base64');
      return {
        exact: pem,
        'YAML |-': pem.trimEnd(),
        CRLF: pem.replace(/\n/g, '\r\n'),
        're-encoded': `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----`,
      };
    };

    it('is refused in any encoding outside test, ci-test and development', async () => {
      for (const [name, privateKeyPem] of Object.entries(variants())) {
        for (const environment of ['production', 'staging', undefined]) {
          const config = testConfig({ api: { machineTokens: { privateKeyPem } } });
          const thrown = await caught(() => loadMachineTokenKeys(config, { environment }));
          expect(thrown, `${name} in ${environment}`).toBeInstanceOf(Error);
          expect((thrown as Error).message).toContain('api.machineTokens.privateKeyPem');
          expect((thrown as Error).message).not.toContain(privateKeyPem);
        }
      }
    });

    it('is accepted in test, ci-test and development', async () => {
      for (const environment of ['test', 'ci-test', 'development']) {
        const config = testConfig({ api: { machineTokens: { privateKeyPem: variants().CRLF } } });
        expect(await loadMachineTokenKeys(config, { environment }), environment).not.toBeNull();
      }
    });

    it('a fresh key is accepted in production', async () => {
      const config = testConfig({
        api: { machineTokens: { privateKeyPem: pem('ed25519').privateKeyPem } },
      });
      expect(await loadMachineTokenKeys(config, { environment: 'production' })).not.toBeNull();
    });
  });

  it('previousPublicKeys are trusted for verify only', async () => {
    const previous = pem('ed25519');
    const keys = await loadMachineTokenKeys(
      testConfig({
        api: {
          machineTokens: {
            previousPublicKeys: [{ kid: 'test-2026-10', publicKeyPem: previous.publicKeyPem }],
          },
        },
      }),
    );
    expect(keys!.kid).toBe(TEST_MACHINE_KEYS.kid);
    expect([...keys!.verifyKeys.keys()].sort()).toEqual(['test-2026-10', TEST_MACHINE_KEYS.kid]);

    // A token signed by the previous key under its kid verifies; minting always uses the current kid.
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: keys!.issuer,
      aud: keys!.audience,
      sub: 'user-invoker',
      act: { sub: 'job:job-1', client: 'test-worker', job_type: 'CONVERTER_TASK' },
      jti: 'jti-previous',
      ver: 1,
      iat: now,
      orig_iat: now,
      exp: now + 600,
      authorization_details: [{ type: 'job', id: 'job-1', actions: ['update'] }],
    };
    const { SignJWT, importPKCS8 } = await import('jose');
    const previousToken = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'EdDSA', typ: 'scms-job+jwt', kid: 'test-2026-10' })
      .sign(await importPKCS8(previous.privateKeyPem, 'EdDSA'));
    const jobs = memoryJobLookup([jobRow({ id: 'job-1' })]);
    expect((await verifyJobToken(previousToken, keys!, { jobs })).ok).toBe(true);
    const minted = await machine.jobToken({ id: 'job-1', type: 'CONVERTER_TASK' });
    expect(JSON.parse(Buffer.from(minted.split('.')[0], 'base64url').toString()).kid).toBe(
      TEST_MACHINE_KEYS.kid,
    );
  });

  it('a previousPublicKeys kid that repeats the current one is refused', async () => {
    const error = await errorFrom(
      testConfig({
        api: {
          machineTokens: {
            previousPublicKeys: [
              { kid: TEST_MACHINE_KEYS.kid, publicKeyPem: pem('ed25519').publicKeyPem },
            ],
          },
        },
      }),
    );
    expect(error.message).toContain('api.machineTokens.previousPublicKeys');
  });

  it('a previous public key that is not Ed25519 is refused', async () => {
    const error = await errorFrom(
      testConfig({
        api: {
          machineTokens: {
            previousPublicKeys: [{ kid: 'old', publicKeyPem: pem('ec').publicKeyPem }],
          },
        },
      }),
    );
    expect(error.message).toContain('api.machineTokens.previousPublicKeys');
  });

  it('the error never contains the PEM or the secret', async () => {
    const rsa = pem('rsa').privateKeyPem;
    const cases: AppConfig[] = [
      testConfig({ api: { machineTokens: { privateKeyPem: rsa } } }),
      testConfig({
        api: { machineTokens: { queueStampSecret: TEST_SECRETS.handshakeSecret } },
      }),
      testConfig({ api: { machineTokens: { issuer: TEST_SECRETS.handshakeIssuer } } }),
    ];
    for (const config of cases) {
      const error = await errorFrom(config);
      const text = `${error.message} ${error.stack ?? ''} ${JSON.stringify(error)}`;
      for (const value of [
        rsa,
        TEST_MACHINE_KEYS.privateKeyPem,
        TEST_MACHINE_KEYS.queueStampSecret,
        TEST_SECRETS.handshakeSecret,
        'MC4CAQAwBQYDK2VwBCIEI',
      ]) {
        expect(text).not.toContain(value);
      }
    }
  });
});
