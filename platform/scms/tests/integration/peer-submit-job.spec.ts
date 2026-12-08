/* eslint-disable import/no-extraneous-dependencies */
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { uuidv7 } from 'uuidv7';
import type { PeerSenderSite, ServerExtension } from '@curvenote/scms-core';
import { SiteRole } from '@curvenote/scms-db';
import {
  SiteContext,
  ensureSentVersion,
  getPrismaClient,
  peerSubmitHandler,
  setAppExtensions,
  startPeerSend,
  type StorageBackend,
} from '@curvenote/scms-server';
import { DEFAULT_MESSAGE_ACTIONS } from '@curvenote/submission-sender';
import { createTestData, type TestData } from './helpers/mocks';
import {
  answer,
  ensureServiceAccount,
  fakeTransport,
  jobContext,
  jobsFor,
  lastStatusChange,
  queuedJob,
  runFailedDefault,
  statusOf,
  transition,
  workflowOf,
} from './helpers/peerJobs';
import { webhookSender } from './helpers/peerWebhook';

const RECEIVER = 'http://localhost:3031';

const senderWorkflow = workflowOf('TEST_PEER_SENDER', 'PENDING', [
  transition('not_sent', [null, 'NOT_SENT']),
  transition('publish', [null, 'PUBLISHED']),
]);

const answeredForm = {
  template: 'test-form',
  version: 1,
  files: {
    certified: true,
    files: { 'key/manuscript/paper.docx': { slot: 'manuscript', label: 'Main text' } },
  },
};

let testData: TestData;
let serviceAccountId: string;
let signatures = 0;
const submissionIds: string[] = [];
const versionIds: string[] = [];

const signingStorage = {
  ensureConnection: () => undefined,
  knownBucketFromCDN: () => 'prv',
  expiry: { read: 24 * 60 * 60 },
  provider: {
    exists: async () => true,
    signReadUrl: async (bucket: string, id: string) => {
      signatures += 1;
      return `https://signed.example/${bucket}/${id}?signature=${signatures}`;
    },
  },
} as unknown as StorageBackend;

const missingFilesStorage = {
  ...signingStorage,
  provider: { exists: async () => false },
} as unknown as StorageBackend;

function senderExtension(siteName: string, receiverOrigin: string | null = RECEIVER) {
  const site: PeerSenderSite = {
    role: 'sender',
    siteName,
    receiverOrigin: () => receiverOrigin,
    messageActions: {} as PeerSenderSite['messageActions'],
    notSentTransition: 'not_sent',
  };
  const extension: ServerExtension = {
    id: 'test-peer-sender',
    name: 'Test peer sender',
    description: 'Sends peer submissions in tests',
    registerNavigation: () => [],
    getWorkflows: () => ({ workflows: [senderWorkflow] }),
    getPeerSites: () => [site],
  };
  return extension;
}

async function pendingVersion() {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  const submissionId = uuidv7();
  await prisma.submission.create({
    data: {
      id: submissionId,
      date_created: now,
      date_modified: now,
      site: { connect: { id: testData.siteId } },
      work: { connect: { id: testData.workId } },
      submitted_by: { connect: { id: testData.userId } },
      kind: { connect: { id: testData.kindId } },
      collection: { connect: { id: testData.collectionId } },
    },
  });
  submissionIds.push(submissionId);
  return pendingVersionOf(submissionId);
}

async function pendingVersionOf(submissionId: string) {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  const id = uuidv7();
  versionIds.push(id);
  await prisma.submissionVersion.create({
    data: {
      id,
      date_created: now,
      date_modified: now,
      status: 'PENDING',
      metadata: { form: answeredForm },
      submission: { connect: { id: submissionId } },
      work_version: { connect: { id: testData.workVersionId } },
      submitted_by: { connect: { id: testData.userId } },
    },
  });
  return id;
}

async function runAttempt(submissionVersionId: string, attempt: number, storage = signingStorage) {
  const payload = { submission_version_id: submissionVersionId, attempt };
  const id = await queuedJob('PEER_SUBMIT', payload);
  const job = { id, job_type: 'PEER_SUBMIT', payload, invoked_by_id: serviceAccountId };
  const context = await jobContext();
  return peerSubmitHandler(context, job, storage);
}

async function scheduledAttempts(submissionVersionId: string) {
  const jobs = await jobsFor('PEER_SUBMIT', submissionVersionId);
  return jobs.filter((job) => job.status === 'SCHEDULED');
}

async function sentRow(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  return prisma.peerSentVersion.findUniqueOrThrow({
    where: { submission_version_id: submissionVersionId },
  });
}

async function siteContext(api: Record<string, unknown> = {}) {
  const ctx = await jobContext(api);
  return new SiteContext(ctx, { ...testData.context.site });
}

beforeAll(async () => {
  serviceAccountId = await ensureServiceAccount();
  testData = await createTestData(SiteRole.ADMIN);
  setAppExtensions([senderExtension(testData.siteName)]);
  const prisma = await getPrismaClient();
  await prisma.collection.update({
    where: { id: testData.collectionId },
    data: { workflow: senderWorkflow.name },
  });
  await prisma.workVersion.update({
    where: { id: testData.workVersionId },
    data: {
      title: 'FGFR2/3 signaling in limb development',
      authors: ['Ana Ruiz'],
      cdn: 'https://test-cdn-prv.com/',
      metadata: {
        files: {
          'key/manuscript/paper.docx': {
            path: 'key/manuscript/paper.docx',
            name: 'paper.docx',
            slot: 'manuscript',
            label: 'paper.docx',
            uploadDate: '2026-11-24T10:00:00.000Z',
          },
        },
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  const prisma = await getPrismaClient();
  await prisma.peerSentVersion.deleteMany({ where: { submission_id: { in: submissionIds } } });
  await prisma.peerMessage.deleteMany({ where: { direction: 'in', a_ref: { in: submissionIds } } });
  for (const id of versionIds) {
    await prisma.job.deleteMany({
      where: {
        job_type: 'PEER_SUBMIT',
        payload: { path: ['submission_version_id'], equals: id },
      },
    });
  }
});

describe('PEER_SUBMIT', () => {
  test('503 four times then no answer: attempts 1-4 retry at +1 s, +5 s, +30 s and +120 s; attempt 5 is not sent', async () => {
    fakeTransport([answer(503), answer(503), answer(503), answer(503)]);
    const id = await pendingVersion();
    const delays = [1_000, 5_000, 30_000, 120_000];
    for (const [index, delay] of delays.entries()) {
      const attempt = index + 1;
      const before = Date.now();
      await runAttempt(id, attempt);
      const after = Date.now();
      const scheduled = await scheduledAttempts(id);
      expect(scheduled).toHaveLength(attempt);
      const next = scheduled[attempt - 1];
      expect(next.payload).toEqual({ submission_version_id: id, attempt: attempt + 1 });
      const at = Date.parse(next.scheduled_at ?? '');
      expect(at).toBeGreaterThanOrEqual(before + delay);
      expect(at).toBeLessThanOrEqual(after + delay);
    }
    await runAttempt(id, 5);
    expect(await scheduledAttempts(id)).toHaveLength(4);
    expect((await statusOf(id)).status).toBe('NOT_SENT');
    const last = await lastStatusChange(id);
    expect(last?.data).toEqual({ note: `No answer from ${RECEIVER}` });
    expect(await sentRow(id)).toMatchObject({ state: 'not_sent', attempts: 5 });
  });

  test('attempt 2 sends the body attempt 1 saved, without signing the files again', async () => {
    const { bodies } = fakeTransport([answer(503), answer(503)]);
    const id = await pendingVersion();
    const before = signatures;
    await runAttempt(id, 1);
    const signedOnce = signatures;
    await runAttempt(id, 2, missingFilesStorage);
    expect(signedOnce).toBe(before + 1);
    expect(signatures).toBe(signedOnce);
    expect(JSON.parse(bodies[0]).files).toHaveLength(1);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toBe(bodies[0]);
    const row = await sentRow(id);
    expect(bodies[0]).toBe(row.body);
  });

  test('409 revision-not-allowed is not sent on attempt 1 and schedules nothing', async () => {
    fakeTransport([answer(409, { error: 'revision-not-allowed' })]);
    const id = await pendingVersion();
    await runAttempt(id, 1);
    expect(await scheduledAttempts(id)).toHaveLength(0);
    expect((await statusOf(id)).status).toBe('NOT_SENT');
    const last = await lastStatusChange(id);
    expect(last?.data).toEqual({
      note: `${RECEIVER} answered 409: revision-not-allowed`,
    });
  });

  test('a 202 marks the version sent with its bId, and leaves the status to the partner', async () => {
    fakeTransport([answer(202, { bId: 'b-accepted' })]);
    const id = await pendingVersion();
    await runAttempt(id, 1);
    expect(await sentRow(id)).toMatchObject({ state: 'sent', b_id: 'b-accepted' });
    expect((await statusOf(id)).status).toBe('PENDING');
    expect(await scheduledAttempts(id)).toHaveLength(0);
  });

  test('files that are gone before the first attempt make the version not sent', async () => {
    fakeTransport([]);
    const id = await pendingVersion();
    await runAttempt(id, 1, missingFilesStorage);
    expect((await statusOf(id)).status).toBe('NOT_SENT');
    expect(await scheduledAttempts(id)).toHaveLength(0);
  });
});

describe('PEER_SUBMIT when it cannot finish', () => {
  test('a transient storage error on attempt 1 is rethrown for the queue to retry', async () => {
    fakeTransport([]);
    const id = await pendingVersion();
    const unreachableStorage = {
      ...signingStorage,
      provider: {
        exists: async () => {
          throw new Error('connect ECONNREFUSED 127.0.0.1:9000');
        },
      },
    } as unknown as StorageBackend;
    await expect(runAttempt(id, 1, unreachableStorage)).rejects.toThrow('ECONNREFUSED');
    expect((await statusOf(id)).status).toBe('PENDING');
    const prisma = await getPrismaClient();
    expect(await prisma.peerSentVersion.count({ where: { submission_version_id: id } })).toBe(0);
  });

  test('a body saved for another partner closes the send as not sent', async () => {
    fakeTransport([]);
    const id = await pendingVersion();
    const prisma = await getPrismaClient();
    const { submission_id: submissionId } = await prisma.submissionVersion.findUniqueOrThrow({
      where: { id },
    });
    const other = 'https://other-receiver.example';
    await ensureSentVersion(
      { aRef: submissionId, versionId: id, version: 1, metadata: {}, files: [] },
      other,
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await runAttempt(id, 1);
    log.mockRestore();
    expect((await statusOf(id)).status).toBe('NOT_SENT');
    expect((await lastStatusChange(id))?.data).toEqual({ note: "Couldn't prepare the send" });
    expect(await sentRow(id)).toMatchObject({ state: 'not_sent', receiver_origin: other });
  });

  test('version 1 still takes its messages after version 2 was refused', async () => {
    fakeTransport([
      answer(202, { bId: 'b-two-versions' }),
      answer(409, { error: 'revision-not-allowed' }),
    ]);
    const first = await pendingVersion();
    await runAttempt(first, 1);
    const prisma = await getPrismaClient();
    const { submission_id: aRef } = await prisma.submissionVersion.findUniqueOrThrow({
      where: { id: first },
    });
    const second = await pendingVersionOf(aRef);
    await runAttempt(second, 1);
    const secondBefore = await statusOf(second);
    expect(secondBefore.status).toBe('NOT_SENT');
    const post = webhookSender({
      receiverOrigin: RECEIVER,
      workflow: senderWorkflow,
      actions: {
        ...DEFAULT_MESSAGE_ACTIONS,
        posted: { kind: 'transition', transition: 'publish', note: 'Posted' },
      },
    });
    const doi = '10.1101/2026.11.24.000001';
    const response = await post({
      id: uuidv7(),
      type: 'posted',
      seq: 1,
      sentAt: new Date().toISOString(),
      aRef,
      bId: 'b-two-versions',
      version: 1,
      data: { doi, url: `https://doi.org/${doi}` },
    });
    expect(response.status).toBe(200);
    const firstAfter = await statusOf(first);
    const secondAfter = await statusOf(second);
    expect([firstAfter.status, secondAfter.status]).toEqual(['PUBLISHED', 'NOT_SENT']);
    const submission = await prisma.submission.findUniqueOrThrow({ where: { id: aRef } });
    expect(submission.doi).toBe(doi);
  });

  test('the last attempt leaves a version the partner already moved as it is', async () => {
    fakeTransport([answer(503), answer(409, { error: 'revision-not-allowed' })]);
    const id = await pendingVersion();
    await runAttempt(id, 1);
    const prisma = await getPrismaClient();
    await prisma.submissionVersion.update({ where: { id }, data: { status: 'RECEIPT_CONFIRMED' } });
    await runAttempt(id, 2);
    const after = await statusOf(id);
    expect(after.status).toBe('RECEIPT_CONFIRMED');
    const lastChange = await lastStatusChange(id);
    expect(lastChange?.status).not.toBe('NOT_SENT');
  });

  test('a receiver origin with a trailing slash and an uppercase host is sent to as its origin', async () => {
    const { urls } = fakeTransport([answer(202, { bId: 'b-normalized' })]);
    const id = await pendingVersion();
    setAppExtensions([senderExtension(testData.siteName, 'http://LOCALHOST:3031/')]);
    try {
      await runAttempt(id, 1);
    } finally {
      setAppExtensions([senderExtension(testData.siteName)]);
    }
    expect(urls).toEqual([`${RECEIVER}/v1/peer/submission-receiver/submissions`]);
    const row = await sentRow(id);
    expect(row).toMatchObject({ state: 'sent', receiver_origin: RECEIVER });
  });

  test('a retry after sending is switched off closes the saved send as not sent', async () => {
    fakeTransport([answer(503)]);
    const id = await pendingVersion();
    await runAttempt(id, 1);
    setAppExtensions([senderExtension(testData.siteName, null)]);
    try {
      await runAttempt(id, 2);
    } finally {
      setAppExtensions([senderExtension(testData.siteName)]);
    }
    expect((await statusOf(id)).status).toBe('NOT_SENT');
    expect((await lastStatusChange(id))?.data).toEqual({
      note: "Sending to the partner isn't set up",
    });
    expect(await sentRow(id)).toMatchObject({ state: 'not_sent' });
  });

  test('a failed PEER_SUBMIT cleaned up by JOB_FAILED_DEFAULT leaves the version not sent', async () => {
    const id = await pendingVersion();
    const jobId = await queuedJob('PEER_SUBMIT', { submission_version_id: id, attempt: 1 });
    await runFailedDefault(jobId, 'PEER_SUBMIT');
    expect((await statusOf(id)).status).toBe('NOT_SENT');
    expect((await lastStatusChange(id))?.data).toEqual({ note: "Couldn't send" });
  });

  test('JOB_FAILED_DEFAULT leaves a version that was already sent alone', async () => {
    fakeTransport([answer(202, { bId: 'b-sent' })]);
    const id = await pendingVersion();
    await runAttempt(id, 1);
    const jobId = await queuedJob('PEER_SUBMIT', { submission_version_id: id, attempt: 1 });
    await runFailedDefault(jobId, 'PEER_SUBMIT');
    expect((await statusOf(id)).status).toBe('PENDING');
    expect(await sentRow(id)).toMatchObject({ state: 'sent' });
  });
});

describe('startPeerSend', () => {
  test('a version submitted to a sending site queues attempt 1 as the service account', async () => {
    const id = await pendingVersion();
    const context = await siteContext();
    await startPeerSend(context, [senderExtension(testData.siteName)], id);
    const jobs = await jobsFor('PEER_SUBMIT', id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      payload: { submission_version_id: id, attempt: 1 },
      invoked_by_id: serviceAccountId,
    });
  });

  test('a site that sends to no partner queues nothing', async () => {
    const id = await pendingVersion();
    const context = await siteContext();
    await startPeerSend(context, [], id);
    expect(await jobsFor('PEER_SUBMIT', id)).toHaveLength(0);
  });

  test('a send that cannot be queued moves the version to NOT_SENT', async () => {
    const id = await pendingVersion();
    const unknownInvoker = { submissionsServiceAccount: { id: `missing-${uuidv7()}` } };
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const context = await siteContext(unknownInvoker);
    await startPeerSend(context, [senderExtension(testData.siteName)], id);
    log.mockRestore();
    expect(await jobsFor('PEER_SUBMIT', id)).toHaveLength(0);
    expect((await statusOf(id)).status).toBe('NOT_SENT');
    const last = await lastStatusChange(id);
    expect(last?.data).toEqual({ note: "Couldn't queue the send" });
  });
});
