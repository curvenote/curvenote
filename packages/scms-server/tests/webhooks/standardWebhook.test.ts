/* eslint-disable import/no-extraneous-dependencies */
/**
 * Standard Webhooks signatures (`webhook-id`, `webhook-timestamp`,
 * `webhook-signature: v1,<base64 HMAC-SHA256(secret, "<id>.<ts>.<body>")>`), which the relay
 * puts on every notify it forwards and the SCMS checks.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, test, vi } from 'vitest';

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

import {
  checkStandardWebhook,
  checkWebhookRunBinding,
  signStandardWebhook,
} from '../../src/backend/webhooks/standardWebhook.server.js';

type Vector = {
  name: string;
  secret: string;
  id: string;
  timestamp: number;
  body: string;
  signature: string;
};

const VECTORS_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'vectors.json');
const { vectors } = JSON.parse(readFileSync(VECTORS_PATH, 'utf8')) as { vectors: Vector[] };
const V = vectors[0];

function headersFor(v: Vector, overrides: Record<string, string | undefined> = {}) {
  const h = new Headers();
  const values: Record<string, string | undefined> = {
    'webhook-id': v.id,
    'webhook-timestamp': String(v.timestamp),
    'webhook-signature': v.signature,
    ...overrides,
  };
  for (const [k, value] of Object.entries(values)) if (value !== undefined) h.set(k, value);
  return h;
}

beforeEach(() => {
  timing.calls = 0;
});

describe('signStandardWebhook', () => {
  test('the vectors file agrees on both sides', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(3);
    for (const v of vectors) {
      expect(signStandardWebhook(v.secret, v.id, v.timestamp, v.body), v.name).toBe(v.signature);
    }
  });

  test('matches the published Standard Webhooks example for a whsec_ secret', () => {
    expect(
      signStandardWebhook(
        'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
        'msg_p5jXN8AQM9LWM0D4loKWxJek',
        1614265330,
        '{"test": 2432232314}',
      ),
    ).toBe('v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=');
  });
});

describe('checkStandardWebhook', () => {
  // A key shorter than 32 bytes is no key: the vectors with a short one (the published
  // Standard Webhooks example's key is 24 bytes) are refused as no_secret
  test('ok for the vector, and no_secret for a vector whose key is shorter than 32 bytes', () => {
    for (const v of vectors) {
      const key = v.secret.startsWith('whsec_')
        ? Buffer.from(v.secret.slice('whsec_'.length), 'base64')
        : Buffer.from(v.secret, 'utf8');
      expect(
        checkStandardWebhook(headersFor(v), v.body, v.secret, { now: v.timestamp }),
        v.name,
      ).toBe(key.length >= 32 ? 'ok' : 'no_secret');
    }
  });

  // whsec_ alone, or whsec_ and text that is not base64, decodes to an empty HMAC key, with
  // which anyone can sign; any key shorter than 32 bytes is refused the same way
  test.each([
    ['whsec_ alone', 'whsec_'],
    ['whsec_ and text that is not base64', 'whsec_!!!!****'],
    ['whsec_ and a 31-byte key', `whsec_${Buffer.alloc(31, 7).toString('base64')}`],
    ['a 31-character plain secret', 'p'.repeat(31)],
  ])('%s is no_secret, even with a signature made from it', (_name, secret) => {
    const signature = signStandardWebhook(secret, V.id, V.timestamp, V.body);
    const h = headersFor(V, { 'webhook-signature': signature });
    expect(checkStandardWebhook(h, V.body, secret, { now: V.timestamp })).toBe('no_secret');
  });

  test('a 32-byte key is enough', () => {
    const secret = `whsec_${Buffer.alloc(32, 7).toString('base64')}`;
    const signature = signStandardWebhook(secret, V.id, V.timestamp, V.body);
    const h = headersFor(V, { 'webhook-signature': signature });
    expect(checkStandardWebhook(h, V.body, secret, { now: V.timestamp })).toBe('ok');
  });

  test('bad_signature for one changed byte', () => {
    const changedBody = V.body.replace('COMPLETE', 'COMPLETF');
    expect(changedBody).not.toBe(V.body);
    expect(checkStandardWebhook(headersFor(V), changedBody, V.secret, { now: V.timestamp })).toBe(
      'bad_signature',
    );

    const sig = V.signature;
    const flipped = `${sig.slice(0, 5)}${sig[5] === 'A' ? 'B' : 'A'}${sig.slice(6)}`;
    expect(
      checkStandardWebhook(headersFor(V, { 'webhook-signature': flipped }), V.body, V.secret, {
        now: V.timestamp,
      }),
    ).toBe('bad_signature');

    expect(
      checkStandardWebhook(headersFor(V, { 'webhook-id': `${V.id}x` }), V.body, V.secret, {
        now: V.timestamp,
      }),
    ).toBe('bad_signature');

    expect(checkStandardWebhook(headersFor(V), V.body, `${V.secret}x`, { now: V.timestamp })).toBe(
      'bad_signature',
    );
  });

  test('stale at 301 s, ok at 299 s', () => {
    const at = (now: number) => checkStandardWebhook(headersFor(V), V.body, V.secret, { now });
    expect(at(V.timestamp + 301)).toBe('stale');
    expect(at(V.timestamp - 301)).toBe('stale');
    expect(at(V.timestamp + 299)).toBe('ok');
    expect(at(V.timestamp - 299)).toBe('ok');
    expect(at(V.timestamp + 300)).toBe('ok');
  });

  test('a custom tolerance replaces the 5-minute window', () => {
    const opts = { now: V.timestamp + 61, toleranceSeconds: 60 };
    expect(checkStandardWebhook(headersFor(V), V.body, V.secret, opts)).toBe('stale');
  });

  test('a timestamp that is not a number is stale', () => {
    expect(
      checkStandardWebhook(headersFor(V, { 'webhook-timestamp': 'soon' }), V.body, V.secret, {
        now: V.timestamp,
      }),
    ).toBe('stale');
  });

  test('missing without webhook-signature', () => {
    for (const header of ['webhook-signature', 'webhook-id', 'webhook-timestamp']) {
      expect(
        checkStandardWebhook(headersFor(V, { [header]: undefined }), V.body, V.secret, {
          now: V.timestamp,
        }),
        header,
      ).toBe('missing');
    }
  });

  test('uses the current time when now is not given', () => {
    const now = Math.floor(Date.now() / 1000);
    const signature = signStandardWebhook(V.secret, V.id, now, V.body);
    const h = headersFor(V, { 'webhook-timestamp': String(now), 'webhook-signature': signature });
    expect(checkStandardWebhook(h, V.body, V.secret)).toBe('ok');
  });

  test('accepts the second of two signatures', () => {
    const old = signStandardWebhook('a-retired-secret', V.id, V.timestamp, V.body);
    const h = headersFor(V, { 'webhook-signature': `${old} ${V.signature}` });
    expect(checkStandardWebhook(h, V.body, V.secret, { now: V.timestamp })).toBe('ok');
  });

  test('ignores signatures of another version', () => {
    const v2 = V.signature.replace(/^v1,/, 'v2,');
    const h = headersFor(V, { 'webhook-signature': v2 });
    expect(checkStandardWebhook(h, V.body, V.secret, { now: V.timestamp })).toBe('bad_signature');
  });

  test('compares with timingSafeEqual', () => {
    expect(checkStandardWebhook(headersFor(V), V.body, V.secret, { now: V.timestamp })).toBe('ok');
    expect(timing.calls).toBeGreaterThanOrEqual(1);
  });

  test('a truncated signature is refused without throwing', () => {
    const h = headersFor(V, { 'webhook-signature': 'v1,AAAA' });
    expect(checkStandardWebhook(h, V.body, V.secret, { now: V.timestamp })).toBe('bad_signature');
  });
});

// While the relay's secret is rotated, the SCMS accepts the old and the new one
describe('checkStandardWebhook with a list of secrets (rotation overlap)', () => {
  const NEW = 'relay-notify-secret-new-for-the-rotation-test';
  const OLD = 'relay-notify-secret-old-for-the-rotation-test';

  test('a signature made with any secret of the list is ok; one made with none is bad_signature', () => {
    for (const secret of [NEW, OLD]) {
      const h = headersFor(V, {
        'webhook-signature': signStandardWebhook(secret, V.id, V.timestamp, V.body),
      });
      expect(checkStandardWebhook(h, V.body, [NEW, OLD], { now: V.timestamp }), secret).toBe('ok');
    }
    const other = headersFor(V, {
      'webhook-signature': signStandardWebhook(
        'a-third-secret-nobody-configured-here',
        V.id,
        V.timestamp,
        V.body,
      ),
    });
    expect(checkStandardWebhook(other, V.body, [NEW, OLD], { now: V.timestamp })).toBe(
      'bad_signature',
    );
  });

  test('a weak secret in the list is skipped, and a list with no usable secret is no_secret', () => {
    const h = headersFor(V, {
      'webhook-signature': signStandardWebhook('whsec_', V.id, V.timestamp, V.body),
    });
    expect(checkStandardWebhook(h, V.body, ['whsec_', NEW], { now: V.timestamp })).toBe(
      'bad_signature',
    );
    expect(checkStandardWebhook(h, V.body, ['whsec_', 'short'], { now: V.timestamp })).toBe(
      'no_secret',
    );
    expect(checkStandardWebhook(h, V.body, [], { now: V.timestamp })).toBe('no_secret');
  });
});

// The signature covers the webhook-id, and the relay puts the run id in it, so a notify signed
// for one run cannot be replayed to another run's URL
describe('checkWebhookRunBinding', () => {
  const at = (id: string | undefined) => {
    const h = new Headers();
    if (id !== undefined) h.set('webhook-id', id);
    return h;
  };

  test('ok when the webhook-id names the run in the URL', () => {
    expect(checkWebhookRunBinding(at('msg_AbC-d_9.run-1'), 'run-1')).toBe('ok');
    expect(
      checkWebhookRunBinding(
        at('msg_x.0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'),
        '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
      ),
    ).toBe('ok');
  });

  test('mismatch when it names another run', () => {
    expect(checkWebhookRunBinding(at('msg_x.run-2'), 'run-1')).toBe('mismatch');
    expect(checkWebhookRunBinding(at('msg_x.run-1.extra'), 'run-1')).toBe('mismatch');
  });

  test('missing when there is no webhook-id, or it names no run (an older relay)', () => {
    expect(checkWebhookRunBinding(at(undefined), 'run-1')).toBe('missing');
    expect(checkWebhookRunBinding(at('msg_2KWPBgLlAfxdpx2AI54pPJ85f4W'), 'run-1')).toBe('missing');
    expect(checkWebhookRunBinding(at(''), 'run-1')).toBe('missing');
  });
});
