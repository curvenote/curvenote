/* eslint-disable import/no-extraneous-dependencies */
/**
 * The SCMS test config wires the test identity issuer, so the persona sweep and the
 * contract specs can exchange identity tokens on the test server. It trusts exactly the public
 * half of `TEST_IDENTITY_ISSUER`'s key (`testJwks`), accepts the test server's v1 base as the
 * audience a worker derives from its job URL, and lists the test converter worker for
 * CONVERTER_TASK only.
 *
 * The exchange works only while the job's type reads `both` or `exchange`, which
 * needs the type on scoped job tokens. So CONVERTER_TASK is `scoped` and dispatched in `both` on
 * the test server (the bearer still travels, so a worker that does not exchange still works); every
 * other type stays at the defaults.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { load } from 'js-yaml';
import { describe, expect, test } from 'vitest';
import { TEST_IDENTITY_ISSUER, TEST_IDENTITY_PUBLIC_JWK } from '@curvenote/scms-server/testing';
import { CURVENOTE_ROOT } from './suites';

/**
 * A `{ $envVar: { name, fallback } }` entry as app-config reads it with the variable unset: its
 * fallback. The handshake flows suite sets some of these per server profile (tests/flows); every
 * other suite runs with the fallbacks.
 */
function withEnvFallbacks(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withEnvFallbacks);
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, any>;
  if (record.$envVar) return record.$envVar.fallback;
  return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, withEnvFallbacks(v)]));
}

const config = withEnvFallbacks(
  load(readFileSync(path.join(CURVENOTE_ROOT, 'platform/scms/.app-config.test.yml'), 'utf8')),
) as any;
const identity = config.api.platformIdentity;

describe('the test config wires the test identity issuer', () => {
  test('testJwks is the public half of the test issuer key, and nothing private', () => {
    expect(identity.testJwks).toEqual({ keys: [TEST_IDENTITY_PUBLIC_JWK] });
    for (const member of ['d', 'p', 'q', 'dp', 'dq', 'qi']) {
      expect(identity.testJwks.keys[0]).not.toHaveProperty(member);
    }
  });

  test("the audience is the test server's v1 base", () => {
    expect(identity.audiences).toEqual(['http://localhost:3032/v1']);
  });

  test('the converter test worker is listed for CONVERTER_TASK only', () => {
    expect(identity.workers).toEqual([
      {
        email: TEST_IDENTITY_ISSUER.workerEmail,
        sub: TEST_IDENTITY_ISSUER.workerSub,
        jobTypes: ['CONVERTER_TASK'],
      },
    ]);
  });

  test('CONVERTER_TASK alone is dispatched in both (the bearer still travels) and on scoped job tokens', () => {
    expect(identity.dispatch).toEqual({ CONVERTER_TASK: 'both' });
    expect(config.api.machineTokenFormats.jobs.CONVERTER_TASK).toBe('scoped');
  });
});
