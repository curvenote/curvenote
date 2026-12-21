/**
 * `verifyJobToken` checks a job token in a fixed order and names the first failure.
 * One test per failure. Every token is real (minted by `mintJobToken`) or a hand-made JWS from the
 * fixtures; rows come from `memoryJobLookup`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import {
  ACTIVE_JOB_STATUSES,
  MAX_JOB_TOKEN_LIFETIME_SECONDS,
  verifyJobToken,
  type TokenFailure,
} from '../../src/backend/machine-tokens/index.js';
import {
  TEST_MACHINE_KEYS,
  jobRow,
  legacy,
  machine,
  memoryJobLookup,
  testTokenProfile,
} from '../../src/testing/index.js';

const NOW = Math.floor(Date.now() / 1000);
const JOB_ID = 'job-1';
const HEADER = { alg: 'EdDSA', typ: 'scms-job+jwt', kid: TEST_MACHINE_KEYS.kid };

function claims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    iss: TEST_MACHINE_KEYS.issuer,
    aud: TEST_MACHINE_KEYS.audience,
    sub: 'user-invoker',
    act: { sub: `job:${JOB_ID}`, client: 'test-worker', job_type: 'CONVERTER_TASK' },
    jti: 'jti-1',
    ver: 1,
    iat: NOW,
    orig_iat: overrides.iat ?? NOW,
    exp: NOW + 3600,
    authorization_details: [{ type: 'job', id: JOB_ID, actions: ['update'] }],
    ...overrides,
  };
}

const b64 = (value: unknown) =>
  Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

function rows(overrides: Parameters<typeof jobRow>[0] = { id: JOB_ID }) {
  return memoryJobLookup([jobRow({ ...overrides })]);
}

async function verify(
  token: string,
  opts: { jobs?: ReturnType<typeof rows>; now?: number; graceSeconds?: number } = {},
) {
  return verifyJobToken(token, await machine.keys(), {
    jobs: opts.jobs ?? rows(),
    now: opts.now ?? NOW,
    graceSeconds: opts.graceSeconds,
  });
}

async function expectFailure(token: string | Promise<string>, failure: TokenFailure, opts = {}) {
  const result = await verify(await token, opts);
  expect(result).toEqual({ ok: false, failure });
}

const jobToken = (opts: Parameters<typeof machine.jobToken>[1] = {}) =>
  machine.jobToken({ id: JOB_ID, type: 'CONVERTER_TASK' }, { now: NOW, ...opts });

describe('verifyJobToken refusals', () => {
  // malformed
  it('refuses two segments with malformed', async () => {
    const token = await jobToken();
    await expectFailure(token.split('.').slice(0, 2).join('.'), 'malformed');
  });
  it('refuses a 9 KiB token with malformed', async () => {
    await expectFailure(
      machine.craftedJws(HEADER, claims({ padding: 'x'.repeat(9 * 1024) })),
      'malformed',
    );
  });
  it('refuses a non-JSON header with malformed', async () => {
    const [, payload, signature] = (await jobToken()).split('.');
    await expectFailure(`${b64('not json')}.${payload}.${signature}`, 'malformed');
  });
  it('refuses a token that is not base64url with malformed', async () => {
    await expectFailure('a$b.c.d', 'malformed');
    await expectFailure('', 'malformed');
  });

  // typ
  it('refuses a cron token with typ', async () => {
    await expectFailure(machine.cronToken({ method: 'POST', path: '/v1/cron/tick' }), 'typ');
  });
  it('refuses a queue stamp with typ', async () => {
    await expectFailure(machine.queueStamp({ id: JOB_ID, type: 'CONVERTER_TASK' }), 'typ');
  });
  it('refuses a legacy job handshake with typ', async () => {
    await expectFailure(legacy.jobToken(JOB_ID, 'CONVERTER_TASK'), 'typ');
  });
  it('refuses no typ with typ', async () => {
    await expectFailure(
      machine.craftedJws({ alg: 'EdDSA', kid: TEST_MACHINE_KEYS.kid }, claims()),
      'typ',
    );
  });
  it('refuses typ: JWT with typ', async () => {
    await expectFailure(machine.craftedJws({ ...HEADER, typ: 'JWT' }, claims()), 'typ');
  });

  // alg
  it("refuses HS256 signed with the public key's bytes as the secret (alg confusion) with alg", async () => {
    await expectFailure(
      machine.craftedJws({ ...HEADER, alg: 'HS256' }, claims(), { key: 'hs256-public-key' }),
      'alg',
    );
  });
  it('refuses alg: none with alg', async () => {
    await expectFailure(
      machine.craftedJws({ ...HEADER, alg: 'none' }, claims(), { key: 'none' }),
      'alg',
    );
  });
  it('refuses ES256 with alg', async () => {
    await expectFailure(machine.craftedJws({ ...HEADER, alg: 'ES256' }, claims()), 'alg');
  });

  // kid
  it('refuses an unknown kid with kid', async () => {
    await expectFailure(machine.craftedJws({ ...HEADER, kid: 'unknown-kid' }, claims()), 'kid');
  });
  it('refuses no kid with kid', async () => {
    await expectFailure(machine.craftedJws({ alg: 'EdDSA', typ: 'scms-job+jwt' }, claims()), 'kid');
  });

  // signature
  it('refuses the same claims signed with the other key under the test kid with signature', async () => {
    await expectFailure(jobToken({ key: 'other' }), 'signature');
    await expectFailure(machine.craftedJws(HEADER, claims(), { key: 'other' }), 'signature');
  });
  it('refuses a payload tampered after signing with signature', async () => {
    const token = await jobToken();
    await expectFailure(machine.tampered(token, claims({ sub: 'someone-else' })), 'signature');
  });

  // iss, aud
  it('refuses another issuer with iss', async () => {
    await expectFailure(machine.craftedJws(HEADER, claims({ iss: 'https://evil.test' })), 'iss');
  });
  it('refuses another audience with aud', async () => {
    await expectFailure(machine.craftedJws(HEADER, claims({ aud: 'https://evil.test' })), 'aud');
  });
  it('refuses an audience array with aud', async () => {
    await expectFailure(
      machine.craftedJws(HEADER, claims({ aud: [TEST_MACHINE_KEYS.audience] })),
      'aud',
    );
  });

  // exp
  it('refuses an expired token with exp', async () => {
    await expectFailure(jobToken({ now: NOW - 7200 }), 'exp');
  });
  it('refuses a token that expires exactly now with exp', async () => {
    await expectFailure(machine.craftedJws(HEADER, claims({ iat: NOW - 600, exp: NOW })), 'exp');
  });
  it('refuses a token expired 4 min ago without grace with exp', async () => {
    await expectFailure(
      machine.craftedJws(HEADER, claims({ iat: NOW - 3600, exp: NOW - 240 })),
      'exp',
    );
  });
  it('refuses a token without exp with exp', async () => {
    await expectFailure(machine.craftedJws(HEADER, claims({ exp: undefined })), 'exp');
  });

  // iat
  it('refuses iat 2 min ahead with iat', async () => {
    await expectFailure(
      machine.craftedJws(HEADER, claims({ iat: NOW + 120, exp: NOW + 3600 })),
      'iat',
    );
  });
  it('refuses a 25 h lifetime with iat', async () => {
    await expectFailure(
      machine.craftedJws(HEADER, claims({ iat: NOW, exp: NOW + 25 * 3600 })),
      'iat',
    );
    expect(25 * 3600).toBeGreaterThan(MAX_JOB_TOKEN_LIFETIME_SECONDS + 60);
  });
  it('refuses a token without iat with iat', async () => {
    await expectFailure(machine.craftedJws(HEADER, claims({ iat: undefined })), 'iat');
  });

  // claims
  it.each([
    ['missing sub', { sub: undefined }],
    ['an empty sub', { sub: '' }],
    [
      'act.sub without job:',
      { act: { sub: JOB_ID, client: 'test-worker', job_type: 'CONVERTER_TASK' } },
    ],
    [
      'act.sub job: with no id',
      { act: { sub: 'job:', client: 'test-worker', job_type: 'CONVERTER_TASK' } },
    ],
    ['no act.client', { act: { sub: `job:${JOB_ID}`, job_type: 'CONVERTER_TASK' } }],
    ['no act.job_type', { act: { sub: `job:${JOB_ID}`, client: 'test-worker' } }],
    ['no jti', { jti: undefined }],
    ['ver 0', { ver: 0 }],
    ['ver 1.5', { ver: 1.5 }],
    ['ver "1"', { ver: '1' }],
    ['no orig_iat', { orig_iat: undefined }],
    ['orig_iat a string', { orig_iat: String(NOW) }],
    ['orig_iat after iat', { orig_iat: NOW + 1 }],
    ['exp more than 30 days after orig_iat', { orig_iat: NOW - 30 * 86_400 }],
    [
      'an unknown detail type',
      { authorization_details: [{ type: 'site', id: 's', actions: ['update'] }] },
    ],
    [
      'a detail with non-string actions',
      { authorization_details: [{ type: 'job', id: JOB_ID, actions: [1] }] },
    ],
    ['a detail without an id', { authorization_details: [{ type: 'job', actions: ['update'] }] }],
    [
      'upload prefix a/../b/',
      {
        authorization_details: [
          { type: 'upload', cdn: 'tmp.scms.test', key_prefix: 'a/../b/', actions: ['stage'] },
        ],
      },
    ],
    [
      'upload prefix without a trailing slash',
      {
        authorization_details: [
          { type: 'upload', cdn: 'tmp.scms.test', key_prefix: 'abc', actions: ['stage'] },
        ],
      },
    ],
    [
      'an endpoint detail (cron power)',
      {
        authorization_details: [
          { type: 'job', id: JOB_ID, actions: ['update'] },
          {
            type: 'endpoint',
            method: 'POST',
            path: '/v1/jobs/promote-scheduled',
            actions: ['invoke'],
          },
        ],
      },
    ],
    [
      'authorization_details not an array',
      { authorization_details: { type: 'job', id: JOB_ID, actions: ['update'] } },
    ],
  ])('refuses %s with claims', async (_case, overrides) => {
    await expectFailure(machine.craftedJws(HEADER, claims(overrides)), 'claims');
  });

  // job row
  it('refuses no row with job', async () => {
    await expectFailure(jobToken(), 'job', { jobs: memoryJobLookup([]) });
  });
  it('refuses row type CHECK for a CONVERTER_TASK token with job_type', async () => {
    await expectFailure(jobToken(), 'job_type', { jobs: rows({ id: JOB_ID, job_type: 'CHECK' }) });
  });
  it.each([
    JobStatus.COMPLETED,
    JobStatus.FAILED,
    JobStatus.CANCELLED,
    JobStatus.SCHEDULED,
    JobStatus.BLOCKED,
  ])('refuses row %s with status', async (status) => {
    await expectFailure(jobToken(), 'status', { jobs: rows({ id: JOB_ID, status }) });
  });
  it('refuses row token_version 2, token ver 1 with ver', async () => {
    await expectFailure(jobToken({ tokenVersion: 1 }), 'ver', {
      jobs: rows({ id: JOB_ID, token_version: 2 }),
    });
  });
  it.each([
    ['disabled', { disabled: true }],
    ['pending', { pending: true }],
    ['waiting for approval', { ready_for_approval: true }],
  ])('refuses a row whose owner is %s with owner', async (_state, invoked_by) => {
    await expectFailure(jobToken(), 'owner', { jobs: rows({ id: JOB_ID, invoked_by }) });
  });
  it('accepts a row whose owner is active, and one with no owner', async () => {
    const token = await jobToken();
    for (const invoked_by of [
      { disabled: false, pending: false, ready_for_approval: false },
      null,
      undefined,
    ]) {
      const result = await verify(token, { jobs: rows({ id: JOB_ID, invoked_by }) });
      expect(result.ok).toBe(true);
    }
  });
});

describe('verifyJobToken acceptance', () => {
  it('ACTIVE_JOB_STATUSES are QUEUED and RUNNING', () => {
    expect([...ACTIVE_JOB_STATUSES]).toEqual([JobStatus.QUEUED, JobStatus.RUNNING]);
  });

  it('accepts a fresh token for a QUEUED and for a RUNNING job, with the principal named in (b)', async () => {
    const profile = testTokenProfile('CONVERTER_TASK', {
      client: 'task-converter',
      details: (job) => [
        { type: 'job', id: job.id, actions: ['update'] },
        { type: 'work_version', id: job.workVersionId!, actions: ['files:write'] },
        {
          type: 'upload',
          cdn: 'tmp.scms.test',
          key_prefix: 'abc-uuid/',
          actions: ['stage', 'commit'],
        },
      ],
    });
    const token = await machine.jobToken(
      { id: JOB_ID, type: 'CONVERTER_TASK', invokedBy: 'user-7', workVersionId: 'wv-1' },
      { profile, now: NOW, tokenVersion: 4 },
    );
    for (const status of [JobStatus.QUEUED, JobStatus.RUNNING]) {
      const result = await verify(token, {
        jobs: rows({ id: JOB_ID, status, token_version: 4 }),
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.claims.ver).toBe(4);
      expect(result.principal).toEqual({
        kind: 'job',
        jobId: JOB_ID,
        jobType: 'CONVERTER_TASK',
        onBehalfOf: 'user-7',
        client: 'task-converter',
        jti: result.claims.jti,
        grants: [
          { scope: 'job:update', resource: { kind: 'job', id: JOB_ID }, via: 'token' },
          {
            scope: 'machine:work-versions:files:write',
            resource: { kind: 'work_version', id: 'wv-1' },
            via: 'token',
          },
          {
            scope: 'machine:uploads:stage',
            resource: { kind: 'upload', cdn: 'tmp.scms.test', keyPrefix: 'abc-uuid/' },
            via: 'token',
          },
          {
            scope: 'machine:uploads:commit',
            resource: { kind: 'upload', cdn: 'tmp.scms.test', keyPrefix: 'abc-uuid/' },
            via: 'token',
          },
        ],
      });
    }
  });

  it('an expired token within grace is accepted only when graceSeconds is given', async () => {
    const token = await machine.craftedJws(HEADER, claims({ iat: NOW - 3600, exp: NOW - 240 }));
    expect(await verify(token)).toEqual({ ok: false, failure: 'exp' });
    expect((await verify(token, { graceSeconds: 300 })).ok).toBe(true);
    expect(await verify(token, { graceSeconds: 200 })).toEqual({ ok: false, failure: 'exp' });
  });

  it('an unknown action gives no grant and does not fail', async () => {
    const token = await machine.craftedJws(
      HEADER,
      claims({
        authorization_details: [{ type: 'job', id: JOB_ID, actions: ['update', 'delete'] }],
      }),
    );
    const result = await verify(token);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.principal.grants).toEqual([
        { scope: 'job:update', resource: { kind: 'job', id: JOB_ID }, via: 'token' },
      ]);
    }
  });

  it('now defaults to the current time', async () => {
    const result = await verifyJobToken(await jobToken(), await machine.keys(), { jobs: rows() });
    expect(result.ok).toBe(true);
  });
});

describe('verifyJobToken logging', () => {
  const spies: ReturnType<typeof vi.spyOn>[] = [];
  beforeEach(() => {
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      spies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
    }
  });
  afterEach(() => {
    spies.splice(0).forEach((spy) => spy.mockRestore());
  });

  it('the verifier writes nothing to the console', async () => {
    await verify(await jobToken());
    await verify(await jobToken({ key: 'other' }));
    await verify('garbage');
    await verify(await jobToken(), { jobs: memoryJobLookup([]) });
    await verify(legacy.jobToken(JOB_ID, 'CONVERTER_TASK'));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
