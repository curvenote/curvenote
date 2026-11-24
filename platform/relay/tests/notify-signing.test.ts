// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notifySignature, signNotify } from '../app/notify-signing.js';

/**
 * The relay signs each notify it forwards with a Standard Webhooks signature. The
 * vectors are shared with the SCMS verifier (scms-server tests/webhooks/standardWebhook.test.ts).
 */
type Vector = {
  name: string;
  secret: string;
  id: string;
  timestamp: number;
  body: string;
  signature: string;
};

const VECTORS_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../packages/scms-server/tests/webhooks/vectors.json',
);
const { vectors } = JSON.parse(readFileSync(VECTORS_PATH, 'utf8')) as { vectors: Vector[] };

describe('notifySignature', () => {
  it('the vectors file agrees on both sides', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(3);
    for (const v of vectors) {
      expect(notifySignature(v.secret, v.id, v.timestamp, v.body), v.name).toBe(v.signature);
    }
  });
});

describe('signNotify', () => {
  const secret = 'relay-notify-secret-for-this-test';
  const body = JSON.stringify({ event: 'UPLOAD_COMPLETE', client_id: 'run-1' });

  it('returns webhook-id, webhook-timestamp and a v1 signature over id, timestamp and body', () => {
    const now = Date.UTC(2026, 10, 14, 12, 0, 0);
    const headers = signNotify(secret, body, now);
    expect(Object.keys(headers).sort()).toEqual([
      'webhook-id',
      'webhook-signature',
      'webhook-timestamp',
    ]);
    expect(headers['webhook-id']).toMatch(/^msg_[A-Za-z0-9_-]{16,}$/);
    expect(headers['webhook-timestamp']).toBe(String(Math.floor(now / 1000)));
    const expected = createHmac('sha256', Buffer.from(secret, 'utf8'))
      .update(`${headers['webhook-id']}.${headers['webhook-timestamp']}.${body}`)
      .digest('base64');
    expect(headers['webhook-signature']).toBe(`v1,${expected}`);
  });

  it('uses a new id for each notify', () => {
    const a = signNotify(secret, body);
    const b = signNotify(secret, body);
    expect(a['webhook-id']).not.toBe(b['webhook-id']);
  });

  it('defaults the timestamp to now', () => {
    const before = Math.floor(Date.now() / 1000);
    const ts = Number(signNotify(secret, body)['webhook-timestamp']);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
  });
});
