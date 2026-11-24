/**
 * Moving job and cron tokens, and queue stamps, to a new key with an overlap in which
 * both keys verify. One private key signs; `previousPublicKeys` holds both the staged (next) key
 * and the retired one, at most 4; `previousQueueStampSecrets` holds stamp secrets that still verify
 * (never sign), at most 2. Errors name config paths, never values.
 *
 * | Stage                | kid / privateKeyPem | previousPublicKeys | Minted | Verify |
 * | 0. Steady            | A                   | -                  | A      | A      |
 * | 1. Stage the new key | A                   | B (public only)    | A      | A, B   |
 * | 2. Switch signing    | B                   | A (public only)    | B      | A, B   |
 * | 3. Retire            | B                   | -                  | B      | B      |
 */
import { describe, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import {
  loadMachineTokenKeys,
  mintCronToken,
  mintJobToken,
  mintQueueStamp,
  verifyCronToken,
  verifyJobToken,
  verifyQueueStamp,
  type MachineTokenKeys,
} from '../../src/backend/machine-tokens/index.js';
import {
  TEST_MACHINE_KEYS,
  TEST_SECRETS,
  caught,
  jobRow,
  memoryJobLookup,
  testConfig,
  testTokenProfile,
} from '../../src/testing/index.js';

type Pair = { kid: string; privateKeyPem: string; publicKeyPem: string };

function ed25519(kid: string): Pair {
  const pair = generateKeyPairSync('ed25519');
  return {
    kid,
    privateKeyPem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
}

const A = ed25519('key-a');
const B = ed25519('key-b');

/** The machine token block of one rotation stage (fresh config object, so no cache is shared). */
function stage(n: 0 | 1 | 2 | 3, extra: Record<string, unknown> = {}): AppConfig {
  const signing = n < 2 ? A : B;
  const previous = n === 1 ? [B] : n === 2 ? [A] : [];
  return testConfig({
    api: {
      machineTokens: {
        kid: signing.kid,
        privateKeyPem: signing.privateKeyPem,
        previousPublicKeys: previous.map(({ kid, publicKeyPem }) => ({ kid, publicKeyPem })),
        ...extra,
      },
    } as any,
  });
}

async function keysAt(n: 0 | 1 | 2 | 3, extra: Record<string, unknown> = {}) {
  const keys = await loadMachineTokenKeys(stage(n, extra));
  if (!keys) throw new Error('no keys');
  return keys;
}

/** Keys that sign with `pair` but otherwise as `base` (a staged key signing before its stage 2). */
async function signingWith(base: MachineTokenKeys, pair: Pair): Promise<MachineTokenKeys> {
  const staged = await loadMachineTokenKeys(
    testConfig({ api: { machineTokens: { kid: pair.kid, privateKeyPem: pair.privateKeyPem } } }),
  );
  return { ...base, kid: pair.kid, privateKey: staged!.privateKey };
}

const JOB = { id: 'job-1', type: 'CONVERTER_TASK', invokedBy: 'user-invoker', tokenVersion: 1 };
const lookup = () => memoryJobLookup([jobRow({ id: 'job-1' })]);

async function jobTokenBy(keys: MachineTokenKeys) {
  return (await mintJobToken(JOB, testTokenProfile('CONVERTER_TASK'), keys)).token;
}

async function errorFrom(config: AppConfig): Promise<Error> {
  const thrown = await caught(() => loadMachineTokenKeys(config));
  expect(thrown, 'expected loadMachineTokenKeys to reject').toBeInstanceOf(Error);
  return thrown as Error;
}

describe('rotation of the job and cron token key', () => {
  it('stage 1: a token signed by the staged key B verifies while A still signs', async () => {
    const keys = await keysAt(1);
    expect(keys.kid).toBe(A.kid);
    const token = await jobTokenBy(await signingWith(keys, B));
    expect((await verifyJobToken(token, keys, { jobs: lookup() })).ok).toBe(true);
    // A still signs
    const minted = await jobTokenBy(keys);
    expect(JSON.parse(Buffer.from(minted.split('.')[0], 'base64url').toString()).kid).toBe(A.kid);
  });

  it('stage 2: a token minted under A before the switch verifies by its kid', async () => {
    const before = await jobTokenBy(await keysAt(1));
    const keys = await keysAt(2);
    expect(keys.kid).toBe(B.kid);
    expect((await verifyJobToken(before, keys, { jobs: lookup() })).ok).toBe(true);
  });

  it('stage 3: after A is removed, an A token fails with kid', async () => {
    const before = await jobTokenBy(await keysAt(2).then((k) => signingWith(k, A)));
    const keys = await keysAt(3);
    expect(await verifyJobToken(before, keys, { jobs: lookup() })).toEqual({
      ok: false,
      failure: 'kid',
    });
  });

  it('every stage in the rotation table: tokens minted at stage n verify at stage n+1 exactly as the table says', async () => {
    // Which kids each stage mints with, and which it verifies
    const table = [
      { stage: 0, mints: A.kid, verifies: [A.kid] },
      { stage: 1, mints: A.kid, verifies: [A.kid, B.kid] },
      { stage: 2, mints: B.kid, verifies: [A.kid, B.kid] },
      { stage: 3, mints: B.kid, verifies: [B.kid] },
    ] as const;
    for (const row of table) {
      const keys = await keysAt(row.stage);
      expect(keys.kid, `stage ${row.stage} mints`).toBe(row.mints);
      expect([...keys.verifyKeys.keys()].sort(), `stage ${row.stage} verifies`).toEqual(
        [...row.verifies].sort(),
      );
    }
    for (const n of [0, 1, 2] as const) {
      const minted = await jobTokenBy(await keysAt(n));
      const next = table[n + 1];
      const result = await verifyJobToken(minted, await keysAt((n + 1) as 1 | 2 | 3), {
        jobs: lookup(),
      });
      expect(result.ok, `minted at stage ${n}, verified at stage ${n + 1}`).toBe(
        next.verifies.includes(table[n].mints as never),
      );
    }
  });

  it('a cron token follows the same rules', async () => {
    const endpoint = { method: 'POST', path: '/v1/loopback' };
    const underA = (await mintCronToken(endpoint, await keysAt(1))).token;
    expect((await verifyCronToken(underA, await keysAt(2))).ok).toBe(true);
    expect(await verifyCronToken(underA, await keysAt(3))).toEqual({ ok: false, failure: 'kid' });
    const underStagedB = (await mintCronToken(endpoint, await signingWith(await keysAt(1), B)))
      .token;
    expect((await verifyCronToken(underStagedB, await keysAt(1))).ok).toBe(true);
  });
});

describe('the key list rules', () => {
  it('5 previousPublicKeys are refused naming api.machineTokens.previousPublicKeys', async () => {
    const five = [1, 2, 3, 4, 5].map((i) => {
      const { kid, publicKeyPem } = ed25519(`old-${i}`);
      return { kid, publicKeyPem };
    });
    const error = await errorFrom(
      testConfig({ api: { machineTokens: { previousPublicKeys: five } } as any }),
    );
    expect(error.message).toContain('api.machineTokens.previousPublicKeys');
    // Four are fine
    expect(
      await loadMachineTokenKeys(
        testConfig({ api: { machineTokens: { previousPublicKeys: five.slice(0, 4) } } as any }),
      ),
    ).not.toBeNull();
  });

  it('a P-256 previous key is refused', async () => {
    const publicKeyPem = generateKeyPairSync('ec', { namedCurve: 'P-256' })
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString();
    const error = await errorFrom(
      testConfig({
        api: { machineTokens: { previousPublicKeys: [{ kid: 'p256', publicKeyPem }] } } as any,
      }),
    );
    expect(error.message).toContain('api.machineTokens.previousPublicKeys[0]');
  });

  it('the current public key repeated under another kid is refused', async () => {
    const error = await errorFrom(
      stage(0, { previousPublicKeys: [{ kid: 'again', publicKeyPem: A.publicKeyPem }] }),
    );
    expect(error.message).toContain('api.machineTokens.previousPublicKeys[0]');
    // And one previous key under two kids
    const twice = await errorFrom(
      stage(0, {
        previousPublicKeys: [
          { kid: 'b-1', publicKeyPem: B.publicKeyPem },
          { kid: 'b-2', publicKeyPem: B.publicKeyPem },
        ],
      }),
    );
    expect(twice.message).toContain('api.machineTokens.previousPublicKeys[1]');
  });
});

/**
 * The published test public key in `previousPublicKeys` verifies every token the
 * repository's test private key signs. Outside test, ci-test and development it is refused, in any
 * PEM encoding, as the test private key is.
 */
describe('the published test public key as a previous key', () => {
  const withTestPrevious = (publicKeyPem = TEST_MACHINE_KEYS.publicKeyPem) =>
    stage(0, { previousPublicKeys: [{ kid: 'test-key', publicKeyPem }] });

  it('refused outside test, ci-test and development, naming the path', async () => {
    for (const environment of ['production', 'staging', undefined]) {
      const thrown = await caught(() => loadMachineTokenKeys(withTestPrevious(), { environment }));
      expect(thrown, String(environment)).toBeInstanceOf(Error);
      expect((thrown as Error).message).toContain(
        'api.machineTokens.previousPublicKeys[0].publicKeyPem',
      );
      expect((thrown as Error).message).not.toContain('BEGIN');
    }
  });

  it('refused in any PEM encoding (CRLF, indented, no trailing newline)', async () => {
    const crlf = TEST_MACHINE_KEYS.publicKeyPem.trim().split('\n').join('\r\n');
    const indented = TEST_MACHINE_KEYS.publicKeyPem
      .trim()
      .split('\n')
      .map((line) => `  ${line}`)
      .join('\n');
    for (const pem of [crlf, indented]) {
      const thrown = await caught(() =>
        loadMachineTokenKeys(withTestPrevious(pem), { environment: 'production' }),
      );
      expect(thrown).toBeInstanceOf(Error);
    }
  });

  it('accepted in test, ci-test and development', async () => {
    for (const environment of ['test', 'ci-test', 'development']) {
      const keys = await loadMachineTokenKeys(withTestPrevious(), { environment });
      expect(keys?.verifyKeys.has('test-key'), environment).toBe(true);
    }
  });
});

describe('rotation of the queue stamp secret', () => {
  const CURRENT = 'current-stamp-secret-0123456789abcdef';
  const OLD = 'previous-stamp-secret-0123456789abcdef';
  const message = { job_id: 'job-1', job_type: 'CONVERTER_TASK' };

  async function stampKeys(previousQueueStampSecrets?: string[]) {
    const keys = await loadMachineTokenKeys(
      testConfig({
        api: { machineTokens: { queueStampSecret: CURRENT, previousQueueStampSecrets } } as any,
      }),
    );
    return keys!;
  }

  async function stampWith(secret: string) {
    const keys = await stampKeys();
    const { token } = await mintQueueStamp(
      { id: 'job-1', type: 'CONVERTER_TASK' },
      { ...keys, queueStampKey: new TextEncoder().encode(secret) },
    );
    return token;
  }

  it('previousQueueStampKeys is [] when unset', async () => {
    expect((await stampKeys()).previousQueueStampKeys).toEqual([]);
  });

  it('a stamp signed with a previous stamp secret verifies; with an unknown secret it fails with signature', async () => {
    const keys = await stampKeys([OLD]);
    expect((await verifyQueueStamp(await stampWith(OLD), keys, message)).ok).toBe(true);
    expect(
      await verifyQueueStamp(
        await stampWith('unknown-stamp-secret-0123456789abcdef'),
        keys,
        message,
      ),
    ).toEqual({ ok: false, failure: 'signature' });
    // Once the old secret is dropped, its stamps fail
    expect(await verifyQueueStamp(await stampWith(OLD), await stampKeys(), message)).toEqual({
      ok: false,
      failure: 'signature',
    });
  });

  it('a stamp under a previous secret still fails on its claims (the message it came with)', async () => {
    const keys = await stampKeys([OLD]);
    expect(
      await verifyQueueStamp(await stampWith(OLD), keys, { ...message, job_id: 'job-2' }),
    ).toEqual({ ok: false, failure: 'message' });
  });

  it('new stamps are always signed with the current secret', async () => {
    const keys = await stampKeys([OLD]);
    const { token } = await mintQueueStamp({ id: 'job-1', type: 'CONVERTER_TASK' }, keys);
    expect((await verifyQueueStamp(token, keys, message)).ok).toBe(true);
    // It verifies with the current secret alone, and not with the previous one alone
    expect((await verifyQueueStamp(token, await stampKeys(), message)).ok).toBe(true);
    expect(
      await verifyQueueStamp(
        token,
        { ...keys, queueStampKey: new TextEncoder().encode(OLD) },
        message,
      ),
    ).toEqual({ ok: false, failure: 'signature' });
  });

  it('a previous stamp secret equal to the current one, to handshakeSigningSecret or to another previous one is refused', async () => {
    const equalCurrent = await errorFrom(
      testConfig({
        api: {
          machineTokens: { queueStampSecret: CURRENT, previousQueueStampSecrets: [CURRENT] },
        } as any,
      }),
    );
    expect(equalCurrent.message).toContain('api.machineTokens.previousQueueStampSecrets[0]');
    expect(equalCurrent.message).toContain('api.machineTokens.queueStampSecret');

    const equalHandshake = await errorFrom(
      testConfig({
        api: {
          handshakeSigningSecret: 'shared-handshake-secret-0123456789abcdef',
          machineTokens: {
            queueStampSecret: CURRENT,
            previousQueueStampSecrets: ['shared-handshake-secret-0123456789abcdef'],
          },
        } as any,
      }),
    );
    expect(equalHandshake.message).toContain('api.machineTokens.previousQueueStampSecrets[0]');
    expect(equalHandshake.message).toContain('api.handshakeSigningSecret');

    const equalEachOther = await errorFrom(
      testConfig({
        api: {
          machineTokens: { queueStampSecret: CURRENT, previousQueueStampSecrets: [OLD, OLD] },
        } as any,
      }),
    );
    expect(equalEachOther.message).toContain('api.machineTokens.previousQueueStampSecrets[0]');
    expect(equalEachOther.message).toContain('api.machineTokens.previousQueueStampSecrets[1]');
  });

  it('3 previousQueueStampSecrets are refused, and a short one is refused, naming the path', async () => {
    const three = await errorFrom(
      testConfig({
        api: {
          machineTokens: {
            queueStampSecret: CURRENT,
            previousQueueStampSecrets: [`${OLD}-1`, `${OLD}-2`, `${OLD}-3`],
          },
        } as any,
      }),
    );
    expect(three.message).toContain('api.machineTokens.previousQueueStampSecrets');
    const short = await errorFrom(
      testConfig({
        api: {
          machineTokens: { queueStampSecret: CURRENT, previousQueueStampSecrets: ['x'.repeat(31)] },
        } as any,
      }),
    );
    expect(short.message).toContain('api.machineTokens.previousQueueStampSecrets[0]');
    expect(short.message).toContain('32');
  });

  it('config errors never contain a PEM or a secret', async () => {
    const errors = await Promise.all([
      errorFrom(stage(0, { previousPublicKeys: [{ kid: 'again', publicKeyPem: A.publicKeyPem }] })),
      errorFrom(
        testConfig({
          api: {
            machineTokens: { queueStampSecret: CURRENT, previousQueueStampSecrets: [CURRENT] },
          } as any,
        }),
      ),
      errorFrom(
        testConfig({
          api: {
            handshakeSigningSecret: TEST_SECRETS.handshakeSecret,
            machineTokens: { previousQueueStampSecrets: [TEST_SECRETS.handshakeSecret] },
          } as any,
        }),
      ),
    ]);
    for (const error of errors) {
      for (const secret of [
        A.publicKeyPem,
        A.privateKeyPem,
        CURRENT,
        TEST_SECRETS.handshakeSecret,
        'BEGIN',
      ]) {
        expect(error.message).not.toContain(secret);
      }
    }
  });
});
