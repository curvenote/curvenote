import { getConfig } from '../../../app-config.server.js';
import { getPrismaClient } from '../../../backend/prisma.server.js';
import { sha256 } from './tokens.server.js';

/**
 * Throttles on email-code sign-in that aren't per address (those are in `codes.server.ts`):
 * how many codes one IP can have sent, how many wrong codes it can enter, and how many codes go
 * out in all. They stop one client spraying guesses or emails across many addresses, and cap the
 * email a distributed attack can cause. A refusal looks like any other: no email, or a code that
 * didn't work. The limits are set in `auth.email.limits`.
 *
 * Only wrong codes count against an IP, so people on a shared network (a university, an
 * institute) entering their own codes never use it up.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type Limit = { max: number; windowMs: number };

export const DEFAULT_LIMITS = { sendsPerIp: 100, wrongCodesPerIp: 50, sends: 1000 };

/** This deployment's hourly limits: `auth.email.limits`, or the defaults. */
export async function limits() {
  const configured = (await getConfig()).auth?.email?.limits ?? {};
  const hourly = (max: number | undefined, fallback: number): Limit => ({
    max: max ?? fallback,
    windowMs: HOUR_MS,
  });
  return {
    sendsPerIp: hourly(configured.sendsPerIp, DEFAULT_LIMITS.sendsPerIp),
    wrongCodesPerIp: hourly(configured.wrongCodesPerIp, DEFAULT_LIMITS.wrongCodesPerIp),
    sends: hourly(configured.sends, DEFAULT_LIMITS.sends),
  };
}

/**
 * The client's IP. On Vercel the first `x-forwarded-for` entry is the client, set by the
 * platform. Null when there's none (local development): the per-IP throttles then don't apply.
 */
export function clientIp(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip')?.trim() || null;
}

/**
 * What an IP is counted as: an IPv4 address as it is, an IPv6 address as its /64, the block one
 * network is usually given, so a client can't step around a limit by changing address in it.
 */
export function ipGroup(ip: string) {
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/** IPs are stored only as hashes. */
const ipKey = (kind: string, ip: string) => `${kind}:ip:${sha256(ipGroup(ip))}`;

/** A refusal, in the logs: which limit, and the hashed key, never the IP or address. */
function logRefusal(limit: string, key: string) {
  console.warn(`[email sign-in] limit reached: ${limit} (${key.slice(0, 24)})`);
}

/**
 * Counts one request against `key`, unless that would pass `limit` in the current window. True
 * when it's allowed. Each step is one atomic update, so parallel requests can't share a count.
 */
export async function take(key: string, limit: Limit, now = new Date()): Promise<boolean> {
  const prisma = await getPrismaClient();
  const at = now.toISOString();
  const cutoff = new Date(now.getTime() - limit.windowMs).toISOString();
  for (let tries = 0; tries < 3; tries++) {
    // Within the window and under the limit: count it.
    const counted = await prisma.emailSignInThrottle.updateMany({
      where: { key, window_start: { gt: cutoff }, count: { lt: limit.max } },
      data: { count: { increment: 1 } },
    });
    if (counted.count === 1) return true;
    // The window has passed: start a new one with this request.
    const restarted = await prisma.emailSignInThrottle.updateMany({
      where: { key, window_start: { lte: cutoff } },
      data: { count: 1, window_start: at },
    });
    if (restarted.count === 1) return true;
    const row = await prisma.emailSignInThrottle.findUnique({ where: { key } });
    if (row) {
      if (row.count >= limit.max && row.window_start > cutoff) return false;
      continue; // changed under us: try again
    }
    try {
      await prisma.emailSignInThrottle.create({ data: { key, count: 1, window_start: at } });
      // Keys for IPs that went quiet: gone after a day.
      await prisma.emailSignInThrottle.deleteMany({
        where: { window_start: { lt: new Date(now.getTime() - DAY_MS).toISOString() } },
      });
      return true;
    } catch (e: any) {
      if (e?.code !== 'P2002') throw e; // a parallel request made it: try again
    }
  }
  return false;
}

/** Whether `key` has used up `limit` in the current window, without counting anything. */
export async function isSpent(key: string, limit: Limit, now = new Date()) {
  const prisma = await getPrismaClient();
  const row = await prisma.emailSignInThrottle.findUnique({ where: { key } });
  const cutoff = new Date(now.getTime() - limit.windowMs).toISOString();
  return !!row && row.window_start > cutoff && row.count >= limit.max;
}

/** Whether a code may be sent for this request, counting it: under the per-IP and overall limits. */
export async function maySendCode(request: Request, now = new Date()) {
  const limit = await limits();
  const ip = clientIp(request);
  if (ip) {
    const key = ipKey('send', ip);
    if (!(await take(key, limit.sendsPerIp, now))) {
      logRefusal('codes sent per IP', key);
      return false;
    }
  }
  if (!(await take('send:all', limit.sends, now))) {
    logRefusal('codes sent in all', 'send:all');
    return false;
  }
  return true;
}

/** Whether this request may try a code: its IP hasn't entered too many wrong ones. */
export async function mayTryCode(request: Request, now = new Date()) {
  const ip = clientIp(request);
  if (!ip) return true;
  const key = ipKey('wrong', ip);
  if (await isSpent(key, (await limits()).wrongCodesPerIp, now)) {
    logRefusal('wrong codes per IP', key);
    return false;
  }
  return true;
}

/** Counts a wrong code against this request's IP. */
export async function recordWrongCode(request: Request, now = new Date()) {
  const ip = clientIp(request);
  if (ip) await take(ipKey('wrong', ip), (await limits()).wrongCodesPerIp, now);
}
