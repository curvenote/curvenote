// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * An in-memory `emailSignIn` table: just the where clauses the code store uses (equality,
 * `lt`, `gte`) and `increment`.
 */
type Row = Record<string, any>;
const rows = new Map<string, Row>();

function matches(row: Row, where: Row) {
  return Object.entries(where).every(([key, cond]) => {
    const value = row[key] ?? null;
    if (cond && typeof cond === 'object') {
      if ('lt' in cond) return value < cond.lt;
      if ('gte' in cond) return value >= cond.gte;
    }
    return value === (cond ?? null);
  });
}

function apply(row: Row, data: Row) {
  for (const [key, value] of Object.entries(data)) {
    row[key] =
      value && typeof value === 'object' && 'increment' in value
        ? row[key] + value.increment
        : value;
  }
}

const emailSignIn = {
  findUnique: async ({ where }: { where: { email: string } }) => {
    const row = rows.get(where.email);
    return row ? { ...row } : null;
  },
  create: async ({ data }: { data: Row }) => {
    if (rows.has(data.email)) throw Object.assign(new Error('unique'), { code: 'P2002' });
    rows.set(data.email, { attempts: 0, sends: 0, ...data });
  },
  updateMany: async ({ where, data }: { where: Row; data: Row }) => {
    let count = 0;
    for (const row of rows.values()) {
      if (matches(row, where)) {
        apply(row, data);
        count++;
      }
    }
    return { count };
  },
};

vi.mock('../../../app-config.server.js', () => ({
  getConfig: async () => ({ api: { authCookieSecret: 'codes-test-secret' } }),
}));

vi.mock('../../../backend/prisma.server.js', () => ({
  getPrismaClient: async () => ({ emailSignIn }),
}));

const { consumeCode, consumeNonce, liveCode, issueCode, MAX_ATTEMPTS, MAX_SENDS_PER_DAY } =
  await import('./codes.server.js');

const t0 = new Date('2026-11-03T10:00:00.000Z');
const later = (ms: number) => new Date(t0.getTime() + ms);
const MINUTE = 60 * 1000;
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

beforeEach(() => rows.clear());

describe('issueCode', () => {
  it('stores only hashes, under the normalized address', async () => {
    const issued = await issueCode('  Ada@Example.COM ', t0);
    expect(issued?.code).toMatch(/^\d{6}$/);
    const row = rows.get('ada@example.com');
    expect(row).toBeDefined();
    expect(JSON.stringify(row)).not.toContain(issued!.code);
    expect(JSON.stringify(row)).not.toContain(issued!.nonce);
  });

  it('sends one email a minute', async () => {
    expect(await issueCode('ada@example.com', t0)).not.toBeNull();
    expect(await issueCode('ada@example.com', later(30 * 1000))).toBeNull();
    expect(await issueCode('ada@example.com', later(MINUTE + 1))).not.toBeNull();
  });

  it('sends at most ten a day', async () => {
    for (let i = 0; i < MAX_SENDS_PER_DAY; i++) {
      expect(await issueCode('ada@example.com', later(i * 2 * MINUTE))).not.toBeNull();
    }
    expect(await issueCode('ada@example.com', later(MAX_SENDS_PER_DAY * 2 * MINUTE))).toBeNull();
    expect(await issueCode('ada@example.com', later(25 * 60 * MINUTE))).not.toBeNull();
  });
});

describe('liveCode', () => {
  it('is there for 15 minutes after a code is sent, and not once it is used', async () => {
    expect(await liveCode('ada@example.com', t0)).toBeNull();
    const { code } = (await issueCode('ada@example.com', t0))!;
    expect(await liveCode('ADA@example.com', later(15 * MINUTE))).toEqual({
      resendAt: later(MINUTE).toISOString(),
    });
    expect(await liveCode('ada@example.com', later(15 * MINUTE + 1))).toBeNull();
    await consumeCode('ada@example.com', code, later(MINUTE));
    expect(await liveCode('ada@example.com', later(MINUTE))).toBeNull();
  });
});

describe('code hashes', () => {
  it('are keyed with the server secret, not a plain hash of the address and code', async () => {
    const { code } = (await issueCode('ada@example.com', t0))!;
    const { createHash } = await import('node:crypto');
    const plain = createHash('sha256').update(`ada@example.com:${code}`).digest('hex');
    expect(rows.get('ada@example.com')!.code_hash).not.toBe(plain);
  });
});

describe('consumeCode', () => {
  it('accepts the right code once', async () => {
    const { code } = (await issueCode('ada@example.com', t0))!;
    expect(await consumeCode('ADA@example.com', ` ${code} `, later(MINUTE))).toBe(true);
    expect(await consumeCode('ada@example.com', code, later(MINUTE))).toBe(false);
  });

  it('refuses a code after 15 minutes', async () => {
    const { code } = (await issueCode('ada@example.com', t0))!;
    expect(await consumeCode('ada@example.com', code, later(15 * MINUTE + 1))).toBe(false);
  });

  it('refuses a code for another address', async () => {
    const { code } = (await issueCode('ada@example.com', t0))!;
    await issueCode('bob@example.com', t0);
    expect(await consumeCode('bob@example.com', code, later(MINUTE))).toBe(false);
  });

  it('spends the code after five wrong tries, even the right one after them', async () => {
    const { code } = (await issueCode('ada@example.com', t0))!;
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      expect(await consumeCode('ada@example.com', wrong(code), later(MINUTE))).toBe(false);
    }
    expect(await consumeCode('ada@example.com', code, later(MINUTE))).toBe(false);
  });

  it("doesn't reset wrong tries when a new code is sent within the hour", async () => {
    const first = (await issueCode('ada@example.com', t0))!;
    for (let i = 0; i < MAX_ATTEMPTS - 1; i++) {
      await consumeCode('ada@example.com', wrong(first.code), later(MINUTE));
    }
    const second = (await issueCode('ada@example.com', later(2 * MINUTE)))!;
    expect(await consumeCode('ada@example.com', wrong(second.code), later(3 * MINUTE))).toBe(false);
    expect(await consumeCode('ada@example.com', second.code, later(3 * MINUTE))).toBe(false);
  });

  it('starts counting again after the hour', async () => {
    const first = (await issueCode('ada@example.com', t0))!;
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await consumeCode('ada@example.com', wrong(first.code), later(MINUTE));
    }
    const fresh = (await issueCode('ada@example.com', later(61 * MINUTE)))!;
    expect(await consumeCode('ada@example.com', fresh.code, later(62 * MINUTE))).toBe(true);
  });
});

describe('consumeNonce', () => {
  it('accepts the link once, and spends the code with it', async () => {
    const { nonce, code } = (await issueCode('ada@example.com', t0))!;
    expect(await consumeNonce('ada@example.com', nonce)).toBe(true);
    expect(await consumeNonce('ada@example.com', nonce)).toBe(false);
    expect(await consumeCode('ada@example.com', code, later(MINUTE))).toBe(false);
  });

  it('refuses an old link once a new one is sent', async () => {
    const first = (await issueCode('ada@example.com', t0))!;
    await issueCode('ada@example.com', later(2 * MINUTE));
    expect(await consumeNonce('ada@example.com', first.nonce)).toBe(false);
  });
});
