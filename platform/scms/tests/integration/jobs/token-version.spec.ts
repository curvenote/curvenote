/* eslint-disable import/no-extraneous-dependencies */
/**
 * Against the real test database (runs in `E2E · scms` after `prisma migrate deploy`):
 * the `Job.token_version` column exists, a new row starts at 1, and `bumpJobTokenVersion` is an
 * atomic increment that the verifier's lookup reads back.
 */
import { afterAll, describe, expect, test } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import { bumpJobTokenVersion, dbJobTokenLookup, getPrismaClient } from '@curvenote/scms-server';

const created: string[] = [];

async function newJob() {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  const job = await prisma.job.create({
    data: {
      id: uuidv7(),
      date_created: now,
      date_modified: now,
      job_type: 'LOOPBACK',
      status: JobStatus.QUEUED,
      payload: {},
      messages: [],
    },
  });
  created.push(job.id);
  return job;
}

afterAll(async () => {
  const prisma = await getPrismaClient();
  await prisma.job.deleteMany({ where: { id: { in: created } } });
});

describe('Job.token_version', () => {
  test('a new job row has token_version 1', async () => {
    const job = await newJob();
    expect(job.token_version).toBe(1);
    expect(await dbJobTokenLookup().find(job.id)).toEqual({
      id: job.id,
      job_type: 'LOOPBACK',
      status: JobStatus.QUEUED,
      token_version: 1,
      // the lookup also reads the owner's account flags; this job has no owner
      invoked_by: null,
    });
  });

  test('bumpJobTokenVersion makes it 2', async () => {
    const job = await newJob();
    expect(await bumpJobTokenVersion(job.id)).toBe(2);
    expect((await dbJobTokenLookup().find(job.id))?.token_version).toBe(2);
  });
});
