/**
 * `renewJobToken` swaps a live (or just expired) job token for a new one that reaches no
 * further: same subject, actor, version and lifetime, a new `jti`, and grants that can only narrow.
 */
import { describe, expect, it } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { decodeJwt } from 'jose';
import type { AuthorizationDetail } from '@curvenote/scms-core/server';
import type { TokenProfile } from '@curvenote/scms-core/server';
import {
  DEFAULT_JOB_TOKEN_MAX_TOTAL_SECONDS,
  RENEWAL_GRACE_SECONDS,
  renewJobToken,
  verifyJobToken,
  widerThan,
} from '../../src/backend/machine-tokens/index.js';
import {
  TEST_MACHINE_KEYS,
  jobRow,
  machine,
  memoryJobLookup,
  testTokenProfile,
} from '../../src/testing/index.js';

const NOW = Math.floor(Date.now() / 1000);
const JOB = {
  id: 'job-1',
  type: 'CONVERTER_TASK',
  invokedBy: 'user-7',
  workVersionId: 'wv-1',
  upload: { cdn: 'tmp.scms.test', keyPrefix: 'abc-uuid/' },
};

const HELD: AuthorizationDetail[] = [
  { type: 'job', id: 'job-1', actions: ['update'] },
  { type: 'work_version', id: 'wv-1', actions: ['files:write', 'contains:write'] },
  { type: 'upload', cdn: 'tmp.scms.test', key_prefix: 'abc-uuid/', actions: ['stage', 'commit'] },
];

const profile = testTokenProfile('CONVERTER_TASK', {
  client: 'task-converter',
  ttlSeconds: 3600,
  details: () => HELD,
});

function token(opts: { now?: number } = {}) {
  return machine.jobToken(JOB, { profile, now: opts.now ?? NOW, tokenVersion: 2 });
}

async function renew(
  current: string,
  requested?: AuthorizationDetail[],
  opts: {
    status?: JobStatus;
    renewable?: boolean;
    now?: number;
    profile?: TokenProfile | null;
    invoked_by?: Parameters<typeof jobRow>[0]['invoked_by'];
  } = {},
) {
  const using =
    opts.profile === undefined
      ? { ...profile, renewable: opts.renewable ?? true }
      : (opts.profile ?? undefined);
  return renewJobToken(current, requested, await machine.keys(), {
    jobs: memoryJobLookup([
      jobRow({
        id: 'job-1',
        status: opts.status ?? JobStatus.RUNNING,
        token_version: 2,
        invoked_by: opts.invoked_by,
      }),
    ]),
    profile: () => using,
    now: opts.now ?? NOW + 60,
  });
}

describe('renewJobToken', () => {
  it('RENEWAL_GRACE_SECONDS is five minutes', () => {
    expect(RENEWAL_GRACE_SECONDS).toBe(300);
  });

  it('same grants by default', async () => {
    const result = await renew(await token());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.token).toBeTypeOf('string');
    expect(result.claims.authorization_details).toEqual(HELD);
    expect(decodeJwt(result.token!)).toEqual(result.claims);
  });

  it('fewer grants accepted', async () => {
    const fewer: AuthorizationDetail[] = [
      { type: 'job', id: 'job-1', actions: ['update'] },
      { type: 'upload', cdn: 'tmp.scms.test', key_prefix: 'abc-uuid/sub/', actions: ['stage'] },
    ];
    const result = await renew(await token(), fewer);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claims.authorization_details).toEqual(fewer);
    expect(result.principal.grants.map((g) => g.scope)).toEqual([
      'job:update',
      'machine:uploads:stage',
    ]);
  });

  it('renewal signs only the members each detail type defines (a made-up member is dropped)', async () => {
    const asked = [
      { type: 'job', id: 'job-1', actions: ['update'], extra: 'x' },
      {
        type: 'upload',
        cdn: 'tmp.scms.test',
        key_prefix: 'abc-uuid/',
        actions: ['stage'],
        note: { nested: true },
      },
    ] as unknown as AuthorizationDetail[];
    const result = await renew(await token(), asked);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claims.authorization_details).toEqual([
      { type: 'job', id: 'job-1', actions: ['update'] },
      { type: 'upload', cdn: 'tmp.scms.test', key_prefix: 'abc-uuid/', actions: ['stage'] },
    ]);
    expect(JSON.stringify(decodeJwt(result.token!))).not.toMatch(/extra|nested/);
  });

  it('renewal removes duplicate details and duplicate actions', async () => {
    const asked: AuthorizationDetail[] = [
      { type: 'job', id: 'job-1', actions: ['update', 'update'] },
      { type: 'job', id: 'job-1', actions: ['update'] },
      { type: 'work_version', id: 'wv-1', actions: ['files:write'] },
      { type: 'work_version', id: 'wv-1', actions: ['files:write'] },
    ];
    const result = await renew(await token(), asked);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claims.authorization_details).toEqual([
      { type: 'job', id: 'job-1', actions: ['update'] },
      { type: 'work_version', id: 'wv-1', actions: ['files:write'] },
    ]);
  });

  it('a wider upload prefix refused (narrower)', async () => {
    const wider: AuthorizationDetail[] = [
      { type: 'upload', cdn: 'tmp.scms.test', key_prefix: 'abc/', actions: ['stage'] },
    ];
    expect(await renew(await token(), wider)).toEqual({ ok: false, failure: 'narrower' });
    expect(widerThan(wider, HELD)).toEqual(wider);
  });

  it('another action, another resource or another cdn refused (narrower)', async () => {
    for (const wanted of [
      [{ type: 'job', id: 'job-1', actions: ['update', 'read'] }],
      [{ type: 'job', id: 'job-2', actions: ['update'] }],
      [{ type: 'work_version', id: 'wv-2', actions: ['files:write'] }],
      [{ type: 'upload', cdn: 'prv.scms.test', key_prefix: 'abc-uuid/', actions: ['stage'] }],
      [{ type: 'check_run', id: 'run-1', actions: ['pdf-stored:write'] }],
    ] as AuthorizationDetail[][]) {
      expect(await renew(await token(), wanted)).toEqual({ ok: false, failure: 'narrower' });
    }
  });

  it('an upload prefix that climbs out of the held one is refused (claims)', async () => {
    const traversal: AuthorizationDetail[] = [
      {
        type: 'upload',
        cdn: 'tmp.scms.test',
        key_prefix: 'abc-uuid/../other/',
        actions: ['stage'],
      },
    ];
    expect(await renew(await token(), traversal)).toEqual({ ok: false, failure: 'claims' });
  });

  it('a renewal asking for an endpoint detail is refused (claims)', async () => {
    const endpoint = [
      { type: 'endpoint', method: 'POST', path: '/v1/jobs/promote-scheduled', actions: ['invoke'] },
    ] as AuthorizationDetail[];
    expect(await renew(await token(), endpoint)).toEqual({ ok: false, failure: 'claims' });
  });

  it('a non-renewable job type refused (renewable)', async () => {
    expect(await renew(await token(), undefined, { renewable: false })).toEqual({
      ok: false,
      failure: 'renewable',
    });
  });

  it('a job type with no profile refused (renewable)', async () => {
    expect(await renew(await token(), undefined, { profile: null })).toEqual({
      ok: false,
      failure: 'renewable',
    });
  });

  it('expired 4 min ago accepted, 6 min ago refused', async () => {
    const current = await token();
    const expiry = NOW + 3600;
    expect((await renew(current, undefined, { now: expiry + 240 })).ok).toBe(true);
    expect(await renew(current, undefined, { now: expiry + 360 })).toEqual({
      ok: false,
      failure: 'exp',
    });
  });

  it('a finished job refused (status)', async () => {
    expect(await renew(await token(), undefined, { status: JobStatus.COMPLETED })).toEqual({
      ok: false,
      failure: 'status',
    });
  });

  it('a job whose owner is disabled is refused (owner)', async () => {
    expect(await renew(await token(), undefined, { invoked_by: { disabled: true } })).toEqual({
      ok: false,
      failure: 'owner',
    });
  });

  it('a token for another key or a bumped version is refused', async () => {
    const other = await machine.jobToken(JOB, { profile, now: NOW, tokenVersion: 2, key: 'other' });
    expect(await renew(other)).toEqual({ ok: false, failure: 'signature' });
    const old = await machine.jobToken(JOB, { profile, now: NOW, tokenVersion: 1 });
    expect(await renew(old)).toEqual({ ok: false, failure: 'ver' });
  });

  it('the new token keeps sub, act, ver and the lifetime, with a new jti', async () => {
    const current = await token();
    const before = decodeJwt(current);
    const renewedAt = NOW + 1200;
    const result = await renew(current, undefined, { now: renewedAt });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.claims;
    expect(after.sub).toBe(before.sub);
    expect(after.act).toEqual(before.act);
    expect(after.ver).toBe(before.ver);
    expect(after.iss).toBe(before.iss);
    expect(after.aud).toBe(before.aud);
    expect(after.exp - after.iat).toBe(before.exp! - before.iat!);
    expect(after.iat).toBe(renewedAt);
    expect(after.jti).not.toBe(before.jti);
    // The renewed token verifies as an ordinary job token.
    const verified = await verifyJobToken(result.token!, await machine.keys(), {
      jobs: memoryJobLookup([jobRow({ id: 'job-1', token_version: 2 })]),
      now: renewedAt,
    });
    expect(verified.ok).toBe(true);
  });
});

describe('renewal is capped by the profile', () => {
  const HEADER = { alg: 'EdDSA', typ: 'scms-job+jwt', kid: TEST_MACHINE_KEYS.kid };
  const held = (iat: number, exp: number, origIat = iat) =>
    machine.craftedJws(HEADER, {
      iss: TEST_MACHINE_KEYS.issuer,
      aud: TEST_MACHINE_KEYS.audience,
      sub: 'user-7',
      act: { sub: 'job:job-1', client: 'task-converter', job_type: 'CONVERTER_TASK' },
      jti: 'jti-held',
      ver: 2,
      iat,
      orig_iat: origIat,
      exp,
      authorization_details: HELD,
    });

  it('DEFAULT_JOB_TOKEN_MAX_TOTAL_SECONDS is 24 h', () => {
    expect(DEFAULT_JOB_TOKEN_MAX_TOTAL_SECONDS).toBe(86_400);
  });

  it('the renewed lifetime is min(held lifetime, profile ttlSeconds)', async () => {
    // A held token a day long while the profile now says an hour
    const result = await renew(await held(NOW, NOW + 86_400), undefined, { now: NOW + 60 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claims.exp - result.claims.iat).toBe(3600);
  });

  it('the renewed token keeps orig_iat', async () => {
    const result = await renew(await token(), undefined, { now: NOW + 1200 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claims.orig_iat).toBe(NOW);
    expect(result.claims.iat).toBe(NOW + 1200);
  });

  it('a renewed token never expires later than orig_iat + maxTotalSeconds', async () => {
    const capped = { ...profile, maxTotalSeconds: 7200 };
    const first = await renew(await token(), undefined, { now: NOW + 3500, profile: capped });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.claims.exp).toBe(NOW + 7100);
    const second = await renew(first.token!, undefined, { now: NOW + 7000, profile: capped });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.claims.exp).toBe(NOW + 7200);
    expect(second.claims.orig_iat).toBe(NOW);
    // Past the cap (in the grace window of the last token) nothing more is issued
    expect(await renew(second.token!, undefined, { now: NOW + 7260, profile: capped })).toEqual({
      ok: false,
      failure: 'max_total',
    });
  });

  it('chained renewals in the grace window stop at the default cap of 24 h', async () => {
    const short = { ...profile, ttlSeconds: 600 };
    let current = await machine.jobToken(JOB, { profile: short, now: NOW, tokenVersion: 2 });
    let at = NOW;
    let lastExp = NOW + 600;
    for (let i = 0; i < 400; i += 1) {
      at = lastExp + 299;
      const result = await renew(current, undefined, { now: at, profile: short });
      if (!result.ok) {
        expect(result.failure).toBe('max_total');
        break;
      }
      current = result.token!;
      lastExp = result.claims.exp;
    }
    expect(lastExp).toBeLessThanOrEqual(NOW + DEFAULT_JOB_TOKEN_MAX_TOTAL_SECONDS);
    expect(at).toBeLessThan(NOW + DEFAULT_JOB_TOKEN_MAX_TOTAL_SECONDS + 600);
  });

  it('the old token stays valid until its own exp (renewal is not single-use; documented)', async () => {
    const current = await token();
    const result = await renew(current, undefined, { now: NOW + 60 });
    expect(result.ok).toBe(true);
    const still = await verifyJobToken(current, await machine.keys(), {
      jobs: memoryJobLookup([jobRow({ id: 'job-1', token_version: 2 })]),
      now: NOW + 120,
    });
    expect(still.ok).toBe(true);
  });
});
