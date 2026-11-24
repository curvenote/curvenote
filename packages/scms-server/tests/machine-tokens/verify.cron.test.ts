/**
 * `verifyCronToken` accepts only a cron token: one endpoint, at most 900 s, signed with
 * the machine key. Its principal holds `machine:endpoints:invoke` on that endpoint and nothing else.
 */
import { describe, expect, it } from 'vitest';
import { authorize } from '../../src/backend/authz/index.js';
import { verifyCronToken } from '../../src/backend/machine-tokens/index.js';
import { TEST_MACHINE_KEYS, legacy, machine } from '../../src/testing/index.js';

const NOW = Math.floor(Date.now() / 1000);
const ENDPOINT = { method: 'POST', path: '/v1/cron/tick' };
const HEADER = { alg: 'EdDSA', typ: 'scms-cron+jwt', kid: TEST_MACHINE_KEYS.kid };

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: TEST_MACHINE_KEYS.issuer,
    aud: TEST_MACHINE_KEYS.audience,
    jti: 'cron-jti-1',
    iat: NOW,
    exp: NOW + 900,
    authorization_details: [{ type: 'endpoint', ...ENDPOINT, actions: ['invoke'] }],
    ...overrides,
  };
}

async function verify(token: string) {
  return verifyCronToken(token, await machine.keys(), { now: NOW });
}

describe('verifyCronToken', () => {
  it('accepts its own token; principal holds only machine:endpoints:invoke on that endpoint', async () => {
    const result = await verify(await machine.cronToken(ENDPOINT, { now: NOW }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.principal).toEqual({
      kind: 'cron',
      jti: result.claims.jti,
      grants: [
        {
          scope: 'machine:endpoints:invoke',
          resource: { kind: 'endpoint', ...ENDPOINT },
          via: 'token',
        },
      ],
    });
  });

  it('refuses a job token (typ)', async () => {
    const token = await machine.jobToken({ id: 'job-1', type: 'CONVERTER_TASK' }, { now: NOW });
    expect(await verify(token)).toEqual({ ok: false, failure: 'typ' });
  });

  it('refuses a legacy cron handshake (typ)', async () => {
    expect(await verify(legacy.cronToken('cron:tick'))).toEqual({ ok: false, failure: 'typ' });
  });

  it('refuses a lifetime over 900 s (iat)', async () => {
    const token = await machine.craftedJws(HEADER, claims({ exp: NOW + 901 }));
    expect(await verify(token)).toEqual({ ok: false, failure: 'iat' });
  });

  it('refuses two endpoint details (claims)', async () => {
    const token = await machine.craftedJws(
      HEADER,
      claims({
        authorization_details: [
          { type: 'endpoint', ...ENDPOINT, actions: ['invoke'] },
          { type: 'endpoint', method: 'GET', path: '/v1/cron/other', actions: ['invoke'] },
        ],
      }),
    );
    expect(await verify(token)).toEqual({ ok: false, failure: 'claims' });
  });

  it('refuses a detail that is not an endpoint (claims)', async () => {
    const token = await machine.craftedJws(
      HEADER,
      claims({ authorization_details: [{ type: 'job', id: 'job-1', actions: ['update'] }] }),
    );
    expect(await verify(token)).toEqual({ ok: false, failure: 'claims' });
  });

  it('refuses an expired cron token (exp), another key (signature) and another audience (aud)', async () => {
    expect(await verify(await machine.cronToken(ENDPOINT, { now: NOW - 901 }))).toEqual({
      ok: false,
      failure: 'exp',
    });
    expect(await verify(await machine.cronToken(ENDPOINT, { now: NOW, key: 'other' }))).toEqual({
      ok: false,
      failure: 'signature',
    });
    expect(
      await verify(await machine.craftedJws(HEADER, claims({ aud: 'https://other.test' }))),
    ).toEqual({ ok: false, failure: 'aud' });
  });

  it("a cron token's grant does not match another path or method", async () => {
    const result = await verify(await machine.cronToken(ENDPOINT, { now: NOW }));
    if (!result.ok) throw new Error('expected the cron token to verify');
    const scope = 'machine:endpoints:invoke';
    expect(authorize(result.principal, scope, { kind: 'endpoint', ...ENDPOINT })).toBe(true);
    expect(
      authorize(result.principal, scope, { kind: 'endpoint', method: 'GET', path: ENDPOINT.path }),
    ).toBe(false);
    expect(
      authorize(result.principal, scope, {
        kind: 'endpoint',
        method: 'POST',
        path: '/v1/cron/tick/other',
      }),
    ).toBe(false);
    expect(authorize(result.principal, 'job:update', { kind: 'job', id: 'job-1' })).toBe(false);
  });
});
