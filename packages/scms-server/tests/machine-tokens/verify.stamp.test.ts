/**
 * `verifyQueueStamp` is pure. It checks the stamp's type, algorithm, signature and
 * issuer, then that it names the message's job; whether the job runs stays the row's decision.
 */
import { describe, expect, it } from 'vitest';
import { verifyQueueStamp } from '../../src/backend/machine-tokens/index.js';
import { TEST_MACHINE_KEYS, legacy, machine } from '../../src/testing/index.js';

const JOB = { id: 'job-1', type: 'PUBLISH' };
const MESSAGE = { job_id: 'job-1', job_type: 'PUBLISH' };

async function verify(token: string, message = MESSAGE) {
  return verifyQueueStamp(token, await machine.keys(), message);
}

describe('verifyQueueStamp', () => {
  it('accepts a stamp for its message', async () => {
    const result = await verify(await machine.queueStamp(JOB));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.principal).toBeNull();
    expect(result.claims).toMatchObject({
      iss: TEST_MACHINE_KEYS.issuer,
      jobId: 'job-1',
      jobType: 'PUBLISH',
    });
  });

  it('refuses another job id or job type (message)', async () => {
    const stamp = await machine.queueStamp(JOB);
    expect(await verify(stamp, { job_id: 'job-2', job_type: 'PUBLISH' })).toEqual({
      ok: false,
      failure: 'message',
    });
    expect(await verify(stamp, { job_id: 'job-1', job_type: 'UNPUBLISH' })).toEqual({
      ok: false,
      failure: 'message',
    });
  });

  it('refuses a job token (typ)', async () => {
    const token = await machine.jobToken({ id: 'job-1', type: 'PUBLISH' });
    expect(await verify(token)).toEqual({ ok: false, failure: 'typ' });
  });

  it('refuses a legacy handshake signed with the handshake secret (typ)', async () => {
    expect(await verify(legacy.jobToken('job-1', 'PUBLISH'))).toEqual({
      ok: false,
      failure: 'typ',
    });
  });

  it('refuses an EdDSA-signed stamp (alg)', async () => {
    const token = await machine.craftedJws(
      { alg: 'EdDSA', typ: 'scms-queue+jwt', kid: TEST_MACHINE_KEYS.kid },
      { iss: TEST_MACHINE_KEYS.issuer, jobId: 'job-1', jobType: 'PUBLISH', iat: 1 },
    );
    expect(await verify(token)).toEqual({ ok: false, failure: 'alg' });
  });

  it('refuses a stamp signed with another secret (signature)', async () => {
    const token = await machine.queueStamp(JOB, {
      secret: 'another-queue-stamp-secret-0123456789',
    });
    expect(await verify(token)).toEqual({ ok: false, failure: 'signature' });
  });

  it('refuses a stamp from another issuer (iss) and one without iat (iat)', async () => {
    const { SignJWT } = await import('jose');
    const key = (await machine.keys()).queueStampKey;
    const sign = (claims: Record<string, unknown>) =>
      new SignJWT(claims).setProtectedHeader({ alg: 'HS256', typ: 'scms-queue+jwt' }).sign(key);
    expect(
      await verify(
        await sign({ iss: 'https://other.test', jobId: 'job-1', jobType: 'PUBLISH', iat: 1 }),
      ),
    ).toEqual({ ok: false, failure: 'iss' });
    expect(
      await verify(
        await sign({ iss: TEST_MACHINE_KEYS.issuer, jobId: 'job-1', jobType: 'PUBLISH' }),
      ),
    ).toEqual({ ok: false, failure: 'iat' });
  });

  it('a stamp verifies a year after it was minted', async () => {
    const yearAgo = Math.floor(Date.now() / 1000) - 365 * 24 * 3600;
    const result = await verify(await machine.queueStamp(JOB, { now: yearAgo }));
    expect(result.ok).toBe(true);
  });
});
