/* eslint-disable import/no-extraneous-dependencies */
/**
 * A check run's notify URL carries a random capability that the SCMS stores hashed and
 * compares in constant time, behind `api.notifyCapabilities` (off by default).
 */
import { createHash, createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { caught, serializeArgs, testConfig } from '../../src/testing/index.js';

const db = vi.hoisted(() => ({
  hashes: new Map<string, string | null>(),
  superseded: new Set<string>(),
  update: vi.fn(),
  findUnique: vi.fn(),
}));

const timing = vi.hoisted(() => ({ calls: 0 }));

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    timingSafeEqual: (a: NodeJS.ArrayBufferView, b: NodeJS.ArrayBufferView) => {
      timing.calls += 1;
      return actual.timingSafeEqual(a, b);
    },
  };
});

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: async () => ({
    checkServiceRun: { update: db.update, findUnique: db.findUnique },
  }),
}));

import {
  assertNotifyCapability,
  checkNotifyCapability,
  mintNotifyCapability,
  notifyCapabilityMode,
  notifyPathForLog,
  notifyUrlWithCapability,
  revokeNotifyCapability,
} from '../../src/backend/notifyCapability.server.js';

const RUN = 'run-1';
const OTHER_RUN = 'run-2';
const BASE = 'https://scms.test/v1/hooks/proofig/notify';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function requestFor(runId: string, capability?: string) {
  const path = capability
    ? `/v1/hooks/proofig/notify/${runId}/${capability}`
    : `/v1/hooks/proofig/notify/${runId}`;
  return new Request(`https://scms.test${path}?x=query-string-value`, { method: 'POST' });
}

const config = (mode?: 'off' | 'log' | 'enforce') =>
  testConfig(mode ? { api: { notifyCapabilities: mode } } : {});

beforeEach(() => {
  db.hashes.clear();
  db.update.mockReset();
  db.findUnique.mockReset();
  timing.calls = 0;
  db.update.mockImplementation(
    async ({
      where,
      data,
    }: {
      where: { id: string };
      data: { notify_secret_hash: string | null };
    }) => {
      db.hashes.set(where.id, data.notify_secret_hash);
      return { id: where.id };
    },
  );
  db.superseded.clear();
  db.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    db.hashes.has(where.id) || db.superseded.has(where.id)
      ? {
          notify_secret_hash: db.hashes.get(where.id) ?? null,
          retried: db.superseded.has(where.id),
          successor_id: db.superseded.has(where.id) ? 'run-successor' : null,
        }
      : null,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('notifyCapabilityMode', () => {
  test('defaults to off when the key is unset', () => {
    expect(notifyCapabilityMode(config())).toBe('off');
  });

  test('reads each mode, and an unknown value is off', () => {
    expect(notifyCapabilityMode(config('log'))).toBe('log');
    expect(notifyCapabilityMode(config('enforce'))).toBe('enforce');
    expect(
      notifyCapabilityMode(testConfig({ api: { notifyCapabilities: 'bogus' as never } })),
    ).toBe('off');
  });
});

describe('mintNotifyCapability', () => {
  test('mint stores a hash, not the value', async () => {
    const value = await mintNotifyCapability(RUN);
    expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(db.update).toHaveBeenCalledOnce();
    const args = db.update.mock.calls[0][0];
    expect(args.where).toEqual({ id: RUN });
    expect(args.data).toEqual({ notify_secret_hash: sha256(value) });
    expect(JSON.stringify(args)).not.toContain(value);
  });

  test('each mint is a new random value', async () => {
    const a = await mintNotifyCapability(RUN);
    const b = await mintNotifyCapability(OTHER_RUN);
    expect(a).not.toBe(b);
  });
});

// A job retry must not break the notify URL already handed out
describe('mintNotifyCapability on a retry', () => {
  const SECRET = 'notify-capability-secret-for-the-unit-test-0123456789';
  const withSecret = testConfig({
    api: { notifyCapabilities: 'enforce', notifyCapabilitySecret: SECRET },
  } as never);
  const derived = (runId: string, secret = SECRET) =>
    createHmac('sha256', secret).update(runId, 'utf8').digest('base64url');

  test('with api.notifyCapabilitySecret the capability is HMAC-SHA256(secret, run id), the same on every mint', async () => {
    const first = await mintNotifyCapability(RUN, withSecret);
    const again = await mintNotifyCapability(RUN, withSecret);
    expect(first).toBe(derived(RUN));
    expect(again).toBe(first);
    expect(db.hashes.get(RUN)).toBe(sha256(first!));
    expect(await checkNotifyCapability(RUN, first)).toBe('ok');
    expect(await mintNotifyCapability(OTHER_RUN, withSecret)).toBe(derived(OTHER_RUN));
    expect(derived(RUN, `${SECRET}-other`)).not.toBe(first);
  });

  test('without the secret, a run that already holds a hash is not minted again, so the first URL keeps working', async () => {
    const first = await mintNotifyCapability(RUN, config('enforce'));
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await mintNotifyCapability(RUN, config('enforce'))).toBeUndefined();
    expect(db.update).toHaveBeenCalledOnce();
    expect(await checkNotifyCapability(RUN, first!)).toBe('ok');
  });

  test('without the secret, a superseded run is minted again', async () => {
    db.hashes.set(RUN, sha256('the-old-value'));
    db.superseded.add(RUN);
    const value = await mintNotifyCapability(RUN, config('enforce'));
    expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(db.hashes.get(RUN)).toBe(sha256(value!));
  });
});

describe('checkNotifyCapability', () => {
  test('ok for the value, mismatch for another, missing for none, no_secret for a run without a hash', async () => {
    const value = await mintNotifyCapability(RUN);
    const other = await mintNotifyCapability(OTHER_RUN);
    db.hashes.set('run-no-hash', null);

    expect(await checkNotifyCapability(RUN, value)).toBe('ok');
    expect(await checkNotifyCapability(RUN, other)).toBe('mismatch');
    expect(await checkNotifyCapability(RUN, 'not-the-capability')).toBe('mismatch');
    expect(await checkNotifyCapability(RUN, undefined)).toBe('missing');
    expect(await checkNotifyCapability(RUN, '')).toBe('missing');
    expect(await checkNotifyCapability('run-no-hash', value)).toBe('no_secret');
    expect(await checkNotifyCapability('run-that-does-not-exist', value)).toBe('no_secret');
  });

  test('comparison is constant-time (uses timingSafeEqual)', async () => {
    const value = await mintNotifyCapability(RUN);
    timing.calls = 0;
    expect(await checkNotifyCapability(RUN, value)).toBe('ok');
    expect(timing.calls).toBe(1);
    expect(await checkNotifyCapability(RUN, 'short')).toBe('mismatch');
    expect(timing.calls).toBe(2);
  });
});

describe('revokeNotifyCapability', () => {
  test('clears the stored hash, so the old value no longer matches', async () => {
    const value = await mintNotifyCapability(RUN);
    await revokeNotifyCapability(RUN);
    expect(db.update).toHaveBeenLastCalledWith({
      where: { id: RUN },
      data: { notify_secret_hash: null },
    });
    expect(await checkNotifyCapability(RUN, value)).toBe('no_secret');
  });
});

describe('assertNotifyCapability', () => {
  test('off: assert is a no-op', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    await expect(
      assertNotifyCapability(requestFor(RUN), RUN, undefined, config('off')),
    ).resolves.toBeUndefined();
    await expect(
      assertNotifyCapability(requestFor(RUN), RUN, undefined, config()),
    ).resolves.toBeUndefined();
    expect(db.findUnique).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  test('log: logs outcome and a path without the capability', async () => {
    const value = await mintNotifyCapability(RUN);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});

    await expect(
      assertNotifyCapability(requestFor(RUN, 'wrong-value'), RUN, 'wrong-value', config('log')),
    ).resolves.toBeUndefined();
    await expect(
      assertNotifyCapability(requestFor(RUN), RUN, undefined, config('log')),
    ).resolves.toBeUndefined();
    await expect(
      assertNotifyCapability(requestFor(RUN, value), RUN, value, config('log')),
    ).resolves.toBeUndefined();

    const lines = [...warn.mock.calls, ...info.mock.calls];
    expect(lines).toHaveLength(3);
    for (const args of lines) expect(args[0]).toBe('[notify-capability]');
    expect(warn.mock.calls[0][1]).toEqual({
      mode: 'log',
      outcome: 'mismatch',
      run_id: RUN,
      path: `/v1/hooks/proofig/notify/${RUN}/:capability`,
    });
    expect(warn.mock.calls[1][1]).toEqual({
      mode: 'log',
      outcome: 'missing',
      run_id: RUN,
      path: `/v1/hooks/proofig/notify/${RUN}`,
    });
    expect(info.mock.calls[0][1]).toMatchObject({ mode: 'log', outcome: 'ok', run_id: RUN });
  });

  test('enforce: 401 on mismatch, missing and no_secret', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const value = await mintNotifyCapability(RUN);
    db.hashes.set('run-no-hash', null);

    for (const [runId, presented] of [
      [RUN, 'wrong-value'],
      [RUN, undefined],
      ['run-no-hash', value],
    ] as const) {
      const err = await caught(() =>
        assertNotifyCapability(requestFor(runId, presented), runId, presented, config('enforce')),
      );
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }

    await expect(
      assertNotifyCapability(requestFor(RUN, value), RUN, value, config('enforce')),
    ).resolves.toBeUndefined();
  });

  test('the value never appears in a log line', async () => {
    const value = await mintNotifyCapability(RUN);
    const other = await mintNotifyCapability(OTHER_RUN);
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );

    for (const mode of ['log', 'enforce'] as const) {
      for (const presented of [value, other]) {
        await caught(() =>
          assertNotifyCapability(requestFor(RUN, presented), RUN, presented, config(mode)),
        );
      }
    }

    const text = spies.flatMap((s) => s.mock.calls.map((args) => serializeArgs(args))).join('\n');
    expect(text).toContain('[notify-capability]');
    expect(text).not.toContain(value);
    expect(text).not.toContain(other);
    expect(text).not.toContain(sha256(value));
    expect(text).not.toContain('query-string-value');
  });
});

describe('notifyUrlWithCapability', () => {
  test('notifyUrlWithCapability appends a path segment and leaves the base alone when the capability is undefined', () => {
    expect(notifyUrlWithCapability(BASE, RUN, 'abc_DEF-123')).toBe(`${BASE}/${RUN}/abc_DEF-123`);
    expect(notifyUrlWithCapability(`${BASE}/`, RUN, 'abc')).toBe(`${BASE}/${RUN}/abc`);
    expect(notifyUrlWithCapability(BASE, RUN, undefined)).toBe(`${BASE}/${RUN}`);
  });
});

describe('notifyPathForLog', () => {
  test('is the pathname with the capability segment replaced, and no query string', () => {
    expect(notifyPathForLog(requestFor(RUN, 'cap-value'), 'cap-value')).toBe(
      `/v1/hooks/proofig/notify/${RUN}/:capability`,
    );
    expect(notifyPathForLog(requestFor(RUN), undefined)).toBe(`/v1/hooks/proofig/notify/${RUN}`);
  });
});
