import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { error401 } from '@curvenote/scms-core/server';
import { getPrismaClient } from './prisma.server.js';

/**
 * Notify capabilities for check run hooks.
 *
 * A check run's notify URL (`…/notify/<runId>/<capability>`) carries a capability, base64url: 32
 * random bytes, or HMAC-SHA256(`api.notifyCapabilitySecret`, run id) when that is set.
 * The run row stores only the SHA-256 hex of that value (`CheckServiceRun.notify_secret_hash`),
 * and a hook compares a presented value with it in constant time, so knowing a run id is not
 * enough to change the run. `api.notifyCapabilities` decides what happens: `off` (default) mints
 * nothing and checks nothing, `log` mints for new runs and logs a notify without the right
 * capability, `enforce` also refuses it with a 401.
 *
 * Never logs the capability, its hash, the query string or the full URL.
 */
export type NotifyCapabilityMode = 'off' | 'log' | 'enforce';

export type NotifyCapabilityCheck = 'ok' | 'missing' | 'mismatch' | 'no_secret';

const TAG = '[notify-capability]';
const MODES: readonly NotifyCapabilityMode[] = ['off', 'log', 'enforce'];
const CAPABILITY_BYTES = 32;

/** Reads api.notifyCapabilities; missing or unknown values mean 'off'. */
export function notifyCapabilityMode(config: {
  api?: { notifyCapabilities?: string };
}): NotifyCapabilityMode {
  const value = config?.api?.notifyCapabilities;
  return MODES.includes(value as NotifyCapabilityMode) ? (value as NotifyCapabilityMode) : 'off';
}

function hashCapability(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

type NotifyCapabilityConfig = { api?: { notifyCapabilitySecret?: string } };

/**
 * The run's capability, stores its SHA-256 hex and returns the value (a job retry must
 * not break the notify URL already handed out).
 *
 * With `api.notifyCapabilitySecret` the value is HMAC-SHA256(secret, run id), base64url: the same
 * on every mint for the run, so a retry rebuilds the URL it sent before. Without it the value is 32
 * random bytes, minted only when the run holds no hash yet or was superseded (retried, or given a
 * successor): for a run that holds one, the value cannot be rebuilt from its hash, so nothing is
 * minted and `undefined` is returned (the caller sends the URL without a capability, and the first
 * URL keeps working). Set the secret to rebuild the URL on a retry.
 */
export async function mintNotifyCapability(
  runId: string,
  config: NotifyCapabilityConfig = {},
): Promise<string | undefined> {
  const prisma = await getPrismaClient();
  const secret = config?.api?.notifyCapabilitySecret;
  let value: string;
  if (typeof secret === 'string' && secret.length > 0) {
    value = createHmac('sha256', secret).update(runId, 'utf8').digest('base64url');
  } else {
    const run = await prisma.checkServiceRun.findUnique({
      where: { id: runId },
      select: { notify_secret_hash: true, retried: true, successor_id: true },
    });
    const superseded = run?.retried === true || !!run?.successor_id;
    if (run?.notify_secret_hash && !superseded) {
      console.warn(TAG, {
        outcome: 'kept',
        run_id: runId,
        note: 'the run already holds a capability; set api.notifyCapabilitySecret to rebuild its URL',
      });
      return undefined;
    }
    value = randomBytes(CAPABILITY_BYTES).toString('base64url');
  }
  await prisma.checkServiceRun.update({
    where: { id: runId },
    data: { notify_secret_hash: hashCapability(value).toString('hex') },
  });
  return value;
}

/** Clears the run's stored capability; any later notify for it gets `no_secret`. */
export async function revokeNotifyCapability(runId: string): Promise<void> {
  const prisma = await getPrismaClient();
  await prisma.checkServiceRun.update({
    where: { id: runId },
    data: { notify_secret_hash: null },
  });
}

/**
 * `missing` when nothing is presented, `no_secret` when the run is unknown or has no stored hash,
 * `ok` when the presented value hashes to the stored one (constant-time), otherwise `mismatch`.
 */
export async function checkNotifyCapability(
  runId: string,
  presented: string | undefined,
): Promise<NotifyCapabilityCheck> {
  if (!presented) return 'missing';
  const prisma = await getPrismaClient();
  const run = await prisma.checkServiceRun.findUnique({
    where: { id: runId },
    select: { notify_secret_hash: true },
  });
  const stored = run?.notify_secret_hash;
  if (!stored) return 'no_secret';
  const expected = Buffer.from(stored, 'hex');
  const actual = hashCapability(presented);
  // Both are SHA-256 digests (32 bytes) unless the stored value is corrupt.
  if (expected.length !== actual.length) return 'mismatch';
  return timingSafeEqual(expected, actual) ? 'ok' : 'mismatch';
}

/**
 * The request pathname with the capability segment (when present) replaced by `:capability`: what
 * a notify hook may log instead of `request.url`. No query string.
 */
export function notifyPathForLog(request: Request, presented: string | undefined): string {
  let pathname: string;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return '';
  }
  if (!presented) return pathname;
  return pathname
    .split('/')
    .map((segment) => {
      let decoded = segment;
      try {
        decoded = decodeURIComponent(segment);
      } catch {
        // keep the raw segment
      }
      return segment === presented || decoded === presented ? ':capability' : segment;
    })
    .join('/');
}

/**
 * off: no-op. log: checks and writes one `[notify-capability] { mode, outcome, run_id, path }`
 * line (warn unless ok). enforce: the same, then throws 401 unless the outcome is `ok`.
 */
export async function assertNotifyCapability(
  request: Request,
  runId: string,
  presented: string | undefined,
  config: { api?: { notifyCapabilities?: string } },
): Promise<void> {
  const mode = notifyCapabilityMode(config);
  if (mode === 'off') return;
  const outcome = await checkNotifyCapability(runId, presented);
  const line = { mode, outcome, run_id: runId, path: notifyPathForLog(request, presented) };
  if (outcome === 'ok') {
    console.info(TAG, line);
    return;
  }
  console.warn(TAG, line);
  if (mode === 'enforce') throw error401();
}

/** `<base>/<runId>`, plus `/<capability>` when one is given. */
export function notifyUrlWithCapability(
  baseUrl: string,
  runId: string,
  capability: string | undefined,
): string {
  const base = baseUrl.replace(/\/+$/, '');
  // Run ids and capabilities (base64url) are URL-safe, so neither is encoded. Without a
  // capability the URL is `<base>/<run id>`.
  const url = `${base}/${runId}`;
  return capability ? `${url}/${capability}` : url;
}
