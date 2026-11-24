import { createHmac, randomBytes } from 'node:crypto';

/**
 * Standard Webhooks signatures on the notifies the relay forwards to its clients.
 *
 * `webhook-signature` is `v1,<base64 HMAC-SHA256(key, "<id>.<timestamp>.<body>")>`, where the key
 * is the base64-decoded secret when it starts with `whsec_` and its UTF-8 bytes otherwise. The SCMS
 * checks it with `checkStandardWebhook` (`@curvenote/scms-server`); both sides are pinned to the
 * same vectors (`packages/scms-server/tests/webhooks/vectors.json`).
 *
 * Never log the headers this returns.
 */
export type NotifySignatureHeaders = {
  'webhook-id': string;
  'webhook-timestamp': string;
  'webhook-signature': string;
};

function signingKey(secret: string): Buffer {
  return secret.startsWith('whsec_')
    ? Buffer.from(secret.slice('whsec_'.length), 'base64')
    : Buffer.from(secret, 'utf8');
}

/**
 * The shortest key the relay signs with, the same minimum the SCMS checks. `whsec_` alone, or
 * `whsec_` and text that is not base64, decodes to an empty key.
 */
export const NOTIFY_SIGNING_MIN_KEY_BYTES = 32;

/** Whether the secret's key (decoded after `whsec_`) is long enough to sign with. */
export function isUsableNotifySecret(secret: string | undefined | null): secret is string {
  return typeof secret === 'string' && signingKey(secret).length >= NOTIFY_SIGNING_MIN_KEY_BYTES;
}

/** `v1,<base64>` for the given secret, id, timestamp (unix seconds) and body. */
export function notifySignature(
  secret: string,
  id: string,
  timestamp: number,
  body: string,
): string {
  const mac = createHmac('sha256', signingKey(secret))
    .update(`${id}.${timestamp}.${body}`)
    .digest('base64');
  return `v1,${mac}`;
}

/**
 * The `webhook-id` of a notify: `msg_<random>`, then `.<run id>` when the notify is for a run
 * (the check's client id). The signature covers the id, so the SCMS can refuse a notify signed for
 * one run at another run's URL. The random part is base64url, so the first dot ends it.
 */
export function notifyWebhookId(runId?: string): string {
  const id = `msg_${randomBytes(18).toString('base64url')}`;
  return runId ? `${id}.${runId}` : id;
}

/**
 * Headers that sign `body` (the exact string sent) at `now` (milliseconds, default the current
 * time), for the run `runId` when given.
 */
export function signNotify(
  secret: string,
  body: string,
  now: number = Date.now(),
  runId?: string,
): NotifySignatureHeaders {
  const id = notifyWebhookId(runId);
  const timestamp = Math.floor(now / 1000);
  return {
    'webhook-id': id,
    'webhook-timestamp': String(timestamp),
    'webhook-signature': notifySignature(secret, id, timestamp, body),
  };
}
