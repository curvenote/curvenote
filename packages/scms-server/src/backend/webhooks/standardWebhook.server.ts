import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Standard Webhooks signatures, as the checks relay sends them on every notify it
 * forwards: headers `webhook-id`, `webhook-timestamp` (unix seconds) and `webhook-signature`, a
 * space-separated list of `v1,<base64 HMAC-SHA256(key, "<id>.<timestamp>.<body>")>`.
 *
 * A secret that starts with `whsec_` is a base64 key, as the Standard Webhooks spec defines; any
 * other secret is used as its UTF-8 bytes. Several signatures may be present, and several secrets
 * may be given (secret rotation): any one `v1` match with any usable secret is enough. A notify is
 * accepted only inside the timestamp window.
 */
export type WebhookCheck = 'ok' | 'missing' | 'bad_signature' | 'stale' | 'no_secret';

const DEFAULT_TOLERANCE_SECONDS = 300;
const SIGNATURE_VERSION = 'v1';
/**
 * The shortest HMAC key a check accepts: `whsec_` alone, or `whsec_` and text that is not
 * base64, decodes to an empty key, with which anyone can sign. A shorter key is `no_secret`.
 */
export const STANDARD_WEBHOOK_MIN_KEY_BYTES = 32;

function signingKey(secret: string): Buffer {
  return secret.startsWith('whsec_')
    ? Buffer.from(secret.slice('whsec_'.length), 'base64')
    : Buffer.from(secret, 'utf8');
}

/** Whether the secret's key (decoded after `whsec_`) is long enough to check with. */
export function isUsableWebhookSecret(secret: string | undefined | null): secret is string {
  return typeof secret === 'string' && signingKey(secret).length >= STANDARD_WEBHOOK_MIN_KEY_BYTES;
}

function hmac(secret: string, id: string, timestamp: number | string, body: string): Buffer {
  return createHmac('sha256', signingKey(secret)).update(`${id}.${timestamp}.${body}`).digest();
}

/** `v1,<base64>` for the given secret, id, timestamp (unix seconds) and body. */
export function signStandardWebhook(
  secret: string,
  id: string,
  timestamp: number,
  body: string,
): string {
  return `${SIGNATURE_VERSION},${hmac(secret, id, timestamp, body).toString('base64')}`;
}

/**
 * `no_secret` when the secret's key is shorter than 32 bytes, `missing` when any of the three
 * headers is absent, `stale` when the timestamp is not a number or is more than `toleranceSeconds`
 * (default 300) from `now` (unix seconds, default the current time), `ok` when one of the `v1`
 * signatures matches `rawBody` (compared with timingSafeEqual on equal-length buffers), otherwise
 * `bad_signature`.
 */
export function checkStandardWebhook(
  headers: Headers,
  rawBody: string,
  secret: string | readonly string[],
  opts: { toleranceSeconds?: number; now?: number } = {},
): WebhookCheck {
  // Several secrets while one is rotated: a signature made with any of them is ok
  const secrets = (typeof secret === 'string' ? [secret] : [...secret]).filter(
    isUsableWebhookSecret,
  );
  if (secrets.length === 0) return 'no_secret';
  const id = headers.get('webhook-id');
  const timestampHeader = headers.get('webhook-timestamp');
  const signatureHeader = headers.get('webhook-signature');
  if (!id || !timestampHeader || !signatureHeader) return 'missing';

  const timestamp = /^\d+$/.test(timestampHeader.trim()) ? Number(timestampHeader.trim()) : NaN;
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const tolerance = opts.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > tolerance) return 'stale';

  const expected = secrets.map((key) => hmac(key, id, timestampHeader.trim(), rawBody));
  let matched = false;
  for (const candidate of signatureHeader.split(' ')) {
    const comma = candidate.indexOf(',');
    if (comma < 0 || candidate.slice(0, comma) !== SIGNATURE_VERSION) continue;
    const presented = Buffer.from(candidate.slice(comma + 1), 'base64');
    for (const mac of expected) {
      if (presented.length !== mac.length) continue;
      // Check every candidate, so the time taken does not depend on which one matches.
      if (timingSafeEqual(presented, mac)) matched = true;
    }
  }
  return matched ? 'ok' : 'bad_signature';
}

/** Whether a notify's `webhook-id` names the run it was sent for. */
export type WebhookRunBinding = 'ok' | 'missing' | 'mismatch';

/**
 * The relay's `webhook-id` names the run a notify is for: `msg_<random>.<run id>`, the random
 * part base64url (no dot). The signature covers the id, so a notify signed for one run cannot be
 * replayed to another run's URL once both checks are on. `ok` when the id names `runId`, `mismatch`
 * when it names another run, `missing` when there is no id or it names no run (a relay that sends
 * `msg_<random>`).
 */
export function checkWebhookRunBinding(headers: Headers, runId: string): WebhookRunBinding {
  const id = headers.get('webhook-id');
  if (!id) return 'missing';
  const dot = id.indexOf('.');
  if (dot < 0) return 'missing';
  return id.slice(dot + 1) === runId ? 'ok' : 'mismatch';
}
