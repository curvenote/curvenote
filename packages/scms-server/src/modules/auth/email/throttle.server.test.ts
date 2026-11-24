// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** An in-memory `emailSignInThrottle` table: the where clauses `take` uses. */
type Row = Record<string, any>;
const rows = new Map<string, Row>();

function matches(row: Row, where: Row) {
  return Object.entries(where).every(([key, cond]) => {
    const value = row[key];
    if (cond && typeof cond === 'object') {
      if ('gt' in cond) return value > cond.gt;
      if ('lt' in cond) return value < cond.lt;
      if ('lte' in cond) return value <= cond.lte;
    }
    return value === cond;
  });
}

const emailSignInThrottle = {
  findUnique: async ({ where }: { where: { key: string } }) => {
    const row = rows.get(where.key);
    return row ? { ...row } : null;
  },
  create: async ({ data }: { data: Row }) => {
    if (rows.has(data.key)) throw Object.assign(new Error('unique'), { code: 'P2002' });
    rows.set(data.key, { ...data });
  },
  updateMany: async ({ where, data }: { where: Row; data: Row }) => {
    let count = 0;
    for (const row of rows.values()) {
      if (!matches(row, where)) continue;
      for (const [k, v] of Object.entries(data)) {
        row[k] = v && typeof v === 'object' && 'increment' in v ? row[k] + v.increment : v;
      }
      count++;
    }
    return { count };
  },
  deleteMany: async ({ where }: { where: Row }) => {
    let count = 0;
    for (const [key, row] of rows) if (matches(row, where) && rows.delete(key)) count++;
    return { count };
  },
};

let configured: Record<string, number> = {};
vi.mock('../../../app-config.server.js', () => ({
  getConfig: async () => ({ api: {}, auth: { email: { limits: configured } } }),
}));

vi.mock('../../../backend/prisma.server.js', () => ({
  getPrismaClient: async () => ({ emailSignInThrottle }),
}));

const { clientIp, DEFAULT_LIMITS, ipGroup, maySendCode, mayTryCode, recordWrongCode, take } =
  await import('./throttle.server.js');

const t0 = new Date('2026-11-17T10:00:00.000Z');
const later = (ms: number) => new Date(t0.getTime() + ms);
const HOUR = 60 * 60 * 1000;
const from = (ip?: string) =>
  new Request('http://localhost/auth/email', {
    method: 'POST',
    headers: ip ? { 'x-forwarded-for': `${ip}, 10.0.0.1` } : {},
  });

beforeEach(() => {
  rows.clear();
  configured = {};
});

describe('take', () => {
  it('allows up to the limit in a window, then refuses until the window passes', async () => {
    const limit = { max: 3, windowMs: HOUR };
    for (let i = 0; i < 3; i++) expect(await take('k', limit, later(i))).toBe(true);
    expect(await take('k', limit, later(10))).toBe(false);
    expect(await take('k', limit, later(HOUR + 1))).toBe(true);
  });
});

describe('clientIp', () => {
  it('reads the first x-forwarded-for entry, or x-real-ip', () => {
    expect(clientIp(from('203.0.113.7'))).toBe('203.0.113.7');
    const real = new Request('http://localhost/', { headers: { 'x-real-ip': '198.51.100.2' } });
    expect(clientIp(real)).toBe('198.51.100.2');
    expect(clientIp(from())).toBeNull();
  });
});

describe('ipGroup', () => {
  it('keeps an IPv4 address, and counts an IPv6 address as its /64', () => {
    expect(ipGroup('203.0.113.7')).toBe('203.0.113.7');
    expect(ipGroup('2001:db8:0:1:aaaa::1')).toBe('2001:db8:0:1::/64');
    expect(ipGroup('2001:db8:0:1:bbbb:cccc:dddd:eeee')).toBe('2001:db8:0:1::/64');
    expect(ipGroup('2001:DB8::1')).toBe('2001:db8:0:0::/64');
  });
});

describe('maySendCode', () => {
  it('caps the codes one IP can have sent, whatever the addresses', async () => {
    for (let i = 0; i < DEFAULT_LIMITS.sendsPerIp; i++) {
      expect(await maySendCode(from('203.0.113.7'), later(i))).toBe(true);
    }
    expect(await maySendCode(from('203.0.113.7'), later(1000))).toBe(false);
    expect(await maySendCode(from('198.51.100.2'), later(1000))).toBe(true);
  });

  it('counts one IPv6 /64 as one client', async () => {
    configured = { sendsPerIp: 2 };
    expect(await maySendCode(from('2001:db8:0:1::1'), t0)).toBe(true);
    expect(await maySendCode(from('2001:db8:0:1::2'), t0)).toBe(true);
    expect(await maySendCode(from('2001:db8:0:1::3'), t0)).toBe(false);
  });

  it('caps the codes sent in all, across IPs', async () => {
    configured = { sends: 5 };
    for (let i = 0; i < 5; i++) expect(await maySendCode(from(`10.0.0.${i}`), later(i))).toBe(true);
    expect(await maySendCode(from('192.0.2.1'), later(10))).toBe(false);
  });

  it('takes its limits from auth.email.limits', async () => {
    configured = { sendsPerIp: 1 };
    expect(await maySendCode(from('203.0.113.7'), t0)).toBe(true);
    expect(await maySendCode(from('203.0.113.7'), t0)).toBe(false);
  });

  it('stores a hash of the IP, never the IP', async () => {
    await maySendCode(from('203.0.113.7'), t0);
    expect([...rows.keys()].join(' ')).not.toContain('203.0.113.7');
  });
});

describe('mayTryCode', () => {
  it('counts only wrong codes, so right ones never use up a shared IP', async () => {
    for (let i = 0; i < DEFAULT_LIMITS.wrongCodesPerIp * 2; i++) {
      expect(await mayTryCode(from('203.0.113.7'), later(i))).toBe(true);
    }
  });

  it('refuses an IP once it has entered too many wrong codes, until the hour passes', async () => {
    for (let i = 0; i < DEFAULT_LIMITS.wrongCodesPerIp; i++) {
      expect(await mayTryCode(from('203.0.113.7'), later(i))).toBe(true);
      await recordWrongCode(from('203.0.113.7'), later(i));
    }
    expect(await mayTryCode(from('203.0.113.7'), later(100))).toBe(false);
    expect(await mayTryCode(from('198.51.100.2'), later(100))).toBe(true);
    expect(await mayTryCode(from('203.0.113.7'), later(HOUR + 1))).toBe(true);
  });

  it('has no per-IP limit without an IP (local development)', async () => {
    for (let i = 0; i < DEFAULT_LIMITS.wrongCodesPerIp + 5; i++) {
      await recordWrongCode(from(), later(i));
    }
    expect(await mayTryCode(from(), later(100))).toBe(true);
  });
});
