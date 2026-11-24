/**
 * The three minters write exactly the header and claims the token types name, and
 * refuse what would make a token reach further than its profile says.
 */
import { describe, expect, it, vi } from 'vitest';
import { decodeProtectedHeader, decodeJwt } from 'jose';
import {
  CRON_TOKEN_TTL_SECONDS,
  MAX_JOB_TOKEN_LIFETIME_SECONDS,
  MachineTokensNotConfigured,
  mintCronToken,
  mintJobToken,
  mintQueueStamp,
} from '../../src/backend/machine-tokens/index.js';
import { TEST_MACHINE_KEYS, caught, machine, testTokenProfile } from '../../src/testing/index.js';

const NOW = 1_800_000_000;
const JOB = {
  id: 'job-1',
  type: 'CONVERTER_TASK',
  invokedBy: 'user-invoker',
  workVersionId: 'wv-1',
  upload: { cdn: 'tmp.scms.test', keyPrefix: 'abc-uuid/' },
  tokenVersion: 3,
};

const uploadProfile = testTokenProfile('CONVERTER_TASK', {
  client: 'task-converter',
  ttlSeconds: 1800,
  details: (job) => [
    { type: 'job', id: job.id, actions: ['update'] },
    {
      type: 'upload',
      cdn: job.upload!.cdn,
      key_prefix: job.upload!.keyPrefix,
      actions: ['stage', 'commit'],
    },
  ],
});

describe('mintJobToken', () => {
  it('job token header is EdDSA, scms-job+jwt, kid', async () => {
    const { token } = await mintJobToken(JOB, uploadProfile, await machine.keys(), { now: NOW });
    expect(decodeProtectedHeader(token)).toEqual({
      alg: 'EdDSA',
      typ: 'scms-job+jwt',
      kid: TEST_MACHINE_KEYS.kid,
    });
  });

  it('job token claims are exactly the listed set', async () => {
    const uuid = vi
      .spyOn(crypto, 'randomUUID')
      .mockReturnValue('00000000-0000-4000-8000-000000000001');
    try {
      const { token, claims } = await mintJobToken(JOB, uploadProfile, await machine.keys(), {
        now: NOW,
      });
      expect(decodeJwt(token)).toEqual(claims);
      expect(claims).toStrictEqual({
        iss: TEST_MACHINE_KEYS.issuer,
        aud: TEST_MACHINE_KEYS.audience,
        sub: 'user-invoker',
        act: { sub: 'job:job-1', client: 'task-converter', job_type: 'CONVERTER_TASK' },
        jti: '00000000-0000-4000-8000-000000000001',
        ver: 3,
        iat: NOW,
        orig_iat: NOW,
        exp: NOW + 1800,
        authorization_details: [
          { type: 'job', id: 'job-1', actions: ['update'] },
          {
            type: 'upload',
            cdn: 'tmp.scms.test',
            key_prefix: 'abc-uuid/',
            actions: ['stage', 'commit'],
          },
        ],
      });
    } finally {
      uuid.mockRestore();
    }
  });

  it('a job token carries orig_iat, its first issue time, equal to iat at mint', async () => {
    const { claims } = await mintJobToken(JOB, uploadProfile, await machine.keys(), { now: NOW });
    expect(claims.orig_iat).toBe(NOW);
  });

  it('exp is iat + profile.ttlSeconds', async () => {
    const { claims } = await mintJobToken(JOB, uploadProfile, await machine.keys(), { now: NOW });
    expect(claims.iat).toBe(NOW);
    expect(claims.exp).toBe(NOW + 1800);
  });

  it('iat defaults to the current time', async () => {
    const before = Math.floor(Date.now() / 1000);
    const { claims } = await mintJobToken(JOB, uploadProfile, await machine.keys());
    expect(claims.iat).toBeGreaterThanOrEqual(before);
    expect(claims.iat).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
  });

  it('an unsafe upload prefix refuses to mint', async () => {
    for (const keyPrefix of ['a/../b/', '/abs/', 'no-slash', 'a//b/', './x/', '']) {
      const error = await caught(async () =>
        mintJobToken(
          { ...JOB, upload: { cdn: 'tmp.scms.test', keyPrefix } },
          uploadProfile,
          await machine.keys(),
        ),
      );
      expect(error, keyPrefix).toBeInstanceOf(Error);
    }
  });

  it('a profile for another job type refuses to mint', async () => {
    const error = await caught(async () =>
      mintJobToken(JOB, testTokenProfile('CHECK'), await machine.keys()),
    );
    expect(error).toBeInstanceOf(Error);
  });

  it('a profile longer than MAX_JOB_TOKEN_LIFETIME_SECONDS refuses to mint', async () => {
    const profile = testTokenProfile('CONVERTER_TASK', {
      ttlSeconds: MAX_JOB_TOKEN_LIFETIME_SECONDS + 1,
    });
    expect(
      await caught(async () => mintJobToken(JOB, profile, await machine.keys())),
    ).toBeInstanceOf(Error);
  });

  it('a profile giving an endpoint detail refuses to mint (cron power is never in a job token)', async () => {
    const profile = testTokenProfile('CONVERTER_TASK', {
      details: (job) => [
        { type: 'job', id: job.id, actions: ['update'] },
        {
          type: 'endpoint',
          method: 'POST',
          path: '/v1/jobs/promote-scheduled',
          actions: ['invoke'],
        },
      ],
    });
    expect(
      await caught(async () => mintJobToken(JOB, profile, await machine.keys())),
    ).toBeInstanceOf(Error);
  });

  it.each([
    ['an empty invokedBy', { invokedBy: '' }],
    ['an empty job id', { id: '' }],
    ['an empty job type', { type: '' }],
  ])('%s refuses to mint (verify would refuse the token)', async (_case, change) => {
    const job = { ...JOB, ...change };
    const profile = testTokenProfile(job.type);
    expect(
      await caught(async () => mintJobToken(job, profile, await machine.keys())),
    ).toBeInstanceOf(Error);
  });

  it('two mints differ in jti', async () => {
    const keys = await machine.keys();
    const a = await mintJobToken(JOB, uploadProfile, keys, { now: NOW });
    const b = await mintJobToken(JOB, uploadProfile, keys, { now: NOW });
    expect(a.claims.jti).not.toBe(b.claims.jti);
    expect(a.token).not.toBe(b.token);
  });

  it('mint without keys throws MachineTokensNotConfigured', async () => {
    for (const mint of [
      () => mintJobToken(JOB, uploadProfile, null as any),
      () => mintCronToken({ method: 'POST', path: '/v1/cron/tick' }, undefined as any),
      () => mintQueueStamp({ id: 'job-1', type: 'PUBLISH' }, null as any),
    ]) {
      expect(await caught(mint)).toBeInstanceOf(MachineTokensNotConfigured);
    }
  });
});

describe('mintCronToken', () => {
  it('cron token lives 900 s and names one endpoint', async () => {
    const { token, claims } = await mintCronToken(
      { method: 'POST', path: '/v1/cron/tick' },
      await machine.keys(),
      { now: NOW },
    );
    expect(CRON_TOKEN_TTL_SECONDS).toBe(900);
    expect(decodeProtectedHeader(token)).toEqual({
      alg: 'EdDSA',
      typ: 'scms-cron+jwt',
      kid: TEST_MACHINE_KEYS.kid,
    });
    expect(claims.exp - claims.iat).toBe(900);
    expect(claims.iat).toBe(NOW);
    expect(claims.authorization_details).toEqual([
      { type: 'endpoint', method: 'POST', path: '/v1/cron/tick', actions: ['invoke'] },
    ]);
    expect(Object.keys(decodeJwt(token)).sort()).toEqual(
      ['aud', 'authorization_details', 'exp', 'iat', 'iss', 'jti'].sort(),
    );
    expect(claims.iss).toBe(TEST_MACHINE_KEYS.issuer);
    expect(claims.aud).toBe(TEST_MACHINE_KEYS.audience);
  });
});

describe('mintCronToken refusals', () => {
  it.each([
    ['an empty method', { method: '', path: '/v1/cron/tick' }],
    ['an empty path', { method: 'POST', path: '' }],
    ['a non-string path', { method: 'POST', path: undefined as unknown as string }],
  ])('%s refuses to mint (verify would refuse the token)', async (_case, endpoint) => {
    expect(await caught(async () => mintCronToken(endpoint, await machine.keys()))).toBeInstanceOf(
      Error,
    );
  });
});

describe('mintQueueStamp', () => {
  it('queue stamp is HS256, has no exp and no aud', async () => {
    const { token, claims } = await mintQueueStamp(
      { id: 'job-1', type: 'PUBLISH' },
      await machine.keys(),
      { now: NOW },
    );
    expect(decodeProtectedHeader(token)).toEqual({ alg: 'HS256', typ: 'scms-queue+jwt' });
    expect(decodeJwt(token)).toEqual({
      iss: TEST_MACHINE_KEYS.issuer,
      jobId: 'job-1',
      jobType: 'PUBLISH',
      iat: NOW,
    });
    expect(claims).toEqual(decodeJwt(token));
  });
});
