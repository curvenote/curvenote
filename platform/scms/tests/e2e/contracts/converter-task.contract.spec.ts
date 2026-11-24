/**
 * Contract: the converter worker's real client (`SCMSClient` from scms-tasks), holding
 * a real job token minted with the core CONVERTER_TASK profile over `converterProfileJob` (the job
 * row and its linked work version row), against the real routes of the test server. Every call the
 * converter makes, and the ones it must not. Needs Postgres and the test server: run with
 * `bun run test:e2e:contracts`.
 *
 * The own job is linked to a fresh work version (a UUID key on the public CDN); the other job of
 * the same type to another fresh work's version.
 *
 * Storage: the test config names no reachable bucket. A request that gets past every check and
 * touches storage fails there (5xx), which is still "not 401/403": the uploads row checks that, and
 * the empty-file commit checks the authorization on its own.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JobStatus, getLowLevelPrismaClient } from '@curvenote/scms-db';
import { CORE_TOKEN_PROFILES } from '@curvenote/scms-server';
import { commitUploads } from '../../../../../packages/scms-tasks/src/index.js';
import {
  BASE_URL,
  claimsOf,
  cleanupContractJobs,
  converterJobFor,
  fakeExpressResponse,
  jobStatus,
  mintFor,
  scmsClient,
  seedContractJob,
  type ContractFixture,
} from './harness';

const PROFILE = CORE_TOKEN_PROFILES.CONVERTER_TASK;
const API = `${BASE_URL}/v1`;
const MD5 = 'd41d8cd98f00b204e9800998ecf8427e';

let fixture: ContractFixture;
let token: string;
let tmpDir: string;

const bearer = (t: string) => async () => ({ Authorization: `Bearer ${t}` });
const entry = (name: string) => ({
  name,
  size: 3,
  type: 'application/pdf',
  path: name,
  md5: MD5,
  uploadDate: new Date().toISOString(),
  slot: 'pdf',
});

beforeAll(async () => {
  fixture = await seedContractJob({
    type: 'CONVERTER_TASK',
    status: JobStatus.QUEUED,
    ownWork: true,
  });
  token = await mintFor(fixture, PROFILE, await converterJobFor(fixture.jobId));
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'converter-contract-'));
  fs.writeFileSync(path.join(tmpDir, 'paper.pdf'), '%PDF');
});

afterAll(async () => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  await cleanupContractJobs();
});

describe('CONVERTER_TASK contract: what the converter calls', () => {
  test('the token carries exactly the profile for this job, from the database rows', () => {
    expect(claimsOf(token).authorization_details).toEqual([
      { type: 'job', id: fixture.jobId, actions: ['update'] },
      {
        type: 'work_version',
        id: fixture.workVersionId,
        actions: ['files:write', 'contains:write'],
      },
      {
        type: 'upload',
        cdn: fixture.cdn,
        key_prefix: `${fixture.cdnKey}/`,
        actions: ['stage', 'commit'],
      },
    ]);
  });

  test('jobs.running (200)', async () => {
    const res = fakeExpressResponse();
    await scmsClient(token, fixture).jobs.running(res as any, 'started');
    expect(res.body).toBeUndefined();
    expect(await jobStatus(fixture.jobId)).toBe(JobStatus.RUNNING);
  });

  test('uploads.uploadSingleFileToCdn into the version key: not 401 or 403', async () => {
    const error = await scmsClient(token, fixture)
      .uploads.uploadSingleFileToCdn({
        cdn: fixture.cdn!,
        cdnKey: fixture.cdnKey!,
        localPath: path.join(tmpDir, 'paper.pdf'),
        storagePath: 'exports/paper.pdf',
      })
      .then(
        () => undefined,
        (e: unknown) => e as Error,
      );
    if (error) expect(error.message).not.toMatch(/\b40[13]\b/);
  });

  test('stage and commit with no files, as the client sends them, are authorized (200)', async () => {
    const stage = await fetch(`${API}/uploads/stage`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: [] }),
    });
    expect(stage.status).toBe(200);
    await expect(
      commitUploads(API, bearer(token), { cdn: fixture.cdn!, cdnKey: fixture.cdnKey!, files: [] }),
    ).resolves.toBeUndefined();
  });

  test('works.addFilesToWorkVersion (200)', async () => {
    await scmsClient(token, fixture).works.addFilesToWorkVersion(
      fixture.workId!,
      fixture.workVersionId!,
      [entry('paper.pdf')],
    );
    const prisma = await getLowLevelPrismaClient();
    const version = await prisma.workVersion.findUniqueOrThrow({
      where: { id: fixture.workVersionId! },
      select: { metadata: true },
    });
    expect((version.metadata as any).files['paper.pdf']).toMatchObject({ md5: MD5 });
  });

  test('works.mergeContainsIntoWorkAndVersion (200)', async () => {
    await scmsClient(token, fixture).works.mergeContainsIntoWorkAndVersion(
      fixture.workId!,
      fixture.workVersionId!,
      ['contract-label'],
    );
    const prisma = await getLowLevelPrismaClient();
    const version = await prisma.workVersion.findUniqueOrThrow({
      where: { id: fixture.workVersionId! },
      select: { contains: true },
    });
    expect(version.contains).toContain('contract-label');
  });
});

describe('CONVERTER_TASK contract: what the converter must not do', () => {
  test('must not: submissions.putStatus (403: the route takes job tokens, and the token holds no status grant)', async () => {
    const res = fakeExpressResponse();
    await scmsClient(token, fixture).submissions.putStatus(
      'PUBLISHED',
      fixture.invokedBy,
      res as any,
    );
    expect(res.body?.errors?.[0]).toMatch(/403/);
  });

  test("must not: commit into another work's key (403)", async () => {
    await expect(
      commitUploads(API, bearer(token), {
        cdn: fixture.cdn!,
        cdnKey: fixture.otherCdnKey!,
        files: [],
      }),
    ).rejects.toThrow(/403/);
  });

  test('must not: addFilesToWorkVersion on another version (403)', async () => {
    await expect(
      scmsClient(token, fixture).works.addFilesToWorkVersion(
        fixture.otherWorkId!,
        fixture.otherWorkVersionId!,
        [entry('stolen.pdf')],
      ),
    ).rejects.toThrow(/403/);
  });

  test('must not: a client for another converter job PATCHing this one (403)', async () => {
    const other = await mintFor(fixture, PROFILE, await converterJobFor(fixture.otherJobId));
    const res = fakeExpressResponse();
    // The other job's token, sent to this job's URL
    await scmsClient(other, fixture).jobs.running(res as any, 'not mine');
    expect(res.body?.errors?.[0]).toMatch(/403/);
  });

  test("must not: commit an object another job staged (it is not in this job's namespace)", async () => {
    // The other job's token may stage; this job then names the same md5 in its own commit. The
    // route reads `jobs/<this job>/<md5>`, never the other job's namespace: missing (422), or a
    // storage failure where the stack has no bucket, and never 200
    const other = await mintFor(fixture, PROFILE, await converterJobFor(fixture.otherJobId));
    await fetch(`${API}/uploads/stage`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${other}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: [{ path: 'x.pdf', content_type: 'application/pdf', md5: MD5, size: 0 }],
      }),
    });
    const response = await fetch(`${API}/uploads/commit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cdn: fixture.cdn,
        cdnKey: fixture.cdnKey,
        files: [{ path: 'x.pdf', content_type: 'application/pdf', md5: MD5, size: 0 }],
      }),
    });
    expect(response.status).not.toBe(200);
    expect([401, 403]).not.toContain(response.status);
  });
});

describe('CONVERTER_TASK contract: renewal keeps a long conversion reporting', () => {
  test('a token with 5 minutes left is renewed by the client; the job completes with it', async () => {
    const minted = Math.floor(Date.now() / 1000) - 55 * 60;
    const old = await mintFor(fixture, PROFILE, await converterJobFor(fixture.jobId), {
      now: minted,
    });
    const client = scmsClient(old, fixture);

    const running = fakeExpressResponse();
    await client.jobs.running(running as any, 'still converting');
    expect(running.body).toBeUndefined();
    const renewed = client.currentToken();
    expect(renewed).not.toBe(old);
    // Good at 70 minutes after the first mint, which the first token was not
    expect(claimsOf(renewed).exp).toBeGreaterThanOrEqual(minted + 70 * 60);
    expect(claimsOf(renewed).orig_iat).toBe(minted);

    const completed = fakeExpressResponse();
    await client.jobs.completed(completed as any, 'done', { ok: true });
    expect(completed.statusCode).toBe(200);
    expect(completed.body).toBeUndefined();
    expect(await jobStatus(fixture.jobId)).toBe(JobStatus.COMPLETED);
  });
});
