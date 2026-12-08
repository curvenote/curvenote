/* eslint-disable import/no-extraneous-dependencies */
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { uuidv7 } from 'uuidv7';
import type { Workflow, WorkflowTransition } from '@curvenote/scms-core';
import { SiteRole } from '@curvenote/scms-db';
import {
  buildSubmitInput,
  createDbSenderStore,
  createDbSenderWorkflow,
  dbCreateUserWithPrimaryLinkedAccount,
  ensureSentVersion,
  getConfig,
  getPrismaClient,
  type StorageBackend,
} from '@curvenote/scms-server';
import { createTestData, type TestData } from './helpers/mocks';

const RECEIVER = 'https://receiver.example';
const OTHER_RECEIVER = 'https://other-receiver.example';
const SIGNED = 'https://signed.example';

function transition(name: string, from: string | null, to: string): WorkflowTransition {
  return {
    version: 1,
    name,
    sourceStateName: from,
    targetStateName: to,
    labels: {},
    userTriggered: false,
    help: '',
    requiredScopes: [],
    requiresJob: false,
  };
}

const workflow: Workflow = {
  version: 1,
  name: 'TEST_SENDER',
  label: 'Test sender',
  states: {},
  initialState: 'PENDING',
  transitions: [
    transition('confirm_receipt', null, 'RECEIPT_CONFIRMED'),
    transition('request_new_version', null, 'NEW_VERSION_REQUESTED'),
    transition('publish', 'RECEIPT_CONFIRMED', 'PUBLISHED'),
  ],
};

const signingStorage = {
  ensureConnection: () => undefined,
  knownBucketFromCDN: () => 'prv',
  expiry: { read: 24 * 60 * 60 },
  provider: {
    exists: async () => true,
    signReadUrl: async (bucket: string, id: string) => `${SIGNED}/${bucket}/${id}`,
  },
} as unknown as StorageBackend;

let testData: TestData;
const submissionIds: string[] = [];

async function ensureServiceAccount() {
  const config = await getConfig();
  const id = config.api.submissionsServiceAccount.id;
  const prisma = await getPrismaClient();
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) {
    await dbCreateUserWithPrimaryLinkedAccount({
      id,
      email: `service-${id}@example.com`,
      username: `service-${id}`,
      primaryProvider: 'local',
      displayName: 'Service account',
      profile: { id },
    });
  }
}

async function newSubmission() {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  const id = uuidv7();
  await prisma.submission.create({
    data: {
      id,
      date_created: now,
      date_modified: now,
      site: { connect: { id: testData.siteId } },
      work: { connect: { id: testData.workId } },
      submitted_by: { connect: { id: testData.userId } },
      kind: { connect: { id: testData.kindId } },
      collection: { connect: { id: testData.collectionId } },
    },
  });
  submissionIds.push(id);
  return id;
}

async function addVersion(submissionId: string, status: string, metadata: object = {}) {
  const prisma = await getPrismaClient();
  const id = uuidv7();
  const now = new Date().toISOString();
  await prisma.submissionVersion.create({
    data: {
      id,
      date_created: now,
      date_modified: now,
      status,
      metadata,
      submission: { connect: { id: submissionId } },
      work_version: { connect: { id: testData.workVersionId } },
      submitted_by: { connect: { id: testData.userId } },
    },
  });
  return id;
}

async function statusOf(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  const version = await prisma.submissionVersion.findUniqueOrThrow({
    where: { id: submissionVersionId },
  });
  return version.status;
}

async function sentRow(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  return prisma.peerSentVersion.findUniqueOrThrow({
    where: { submission_version_id: submissionVersionId },
  });
}

async function sentVersionIds(aRef: string) {
  const prisma = await getPrismaClient();
  const rows = await prisma.peerSentVersion.findMany({
    where: { submission_id: aRef },
    orderBy: { version: 'asc' },
  });
  return rows.map((row) => row.submission_version_id);
}

function input(aRef: string, versionId: string, version = 1) {
  return { aRef, versionId, version, metadata: { work: { title: 'A paper' } }, files: [] };
}

async function sentSubmission(status = 'PENDING') {
  const aRef = await newSubmission();
  const versionId = await addVersion(aRef, status);
  await ensureSentVersion(input(aRef, versionId), RECEIVER);
  return { aRef, versionId };
}

function message(aRef: string, seq: number, version = 1) {
  return {
    id: uuidv7(),
    type: 'received',
    seq,
    sentAt: new Date().toISOString(),
    aRef,
    bId: `b-${aRef}`,
    version,
    data: {},
  };
}

beforeAll(async () => {
  await ensureServiceAccount();
  testData = await createTestData(SiteRole.ADMIN);
  const prisma = await getPrismaClient();
  await prisma.workVersion.update({
    where: { id: testData.workVersionId },
    data: {
      title: 'FGFR2/3 signaling in limb development',
      description: 'Limb buds',
      authors: ['Ana Ruiz'],
      date: '2026-11-24',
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
          'key/figures/figure.png': {
            path: 'key/figures/figure.png',
            name: 'figure.png',
            slot: 'figures',
            label: 'figure.png',
            uploadDate: '2026-11-24T10:00:00.000Z',
          },
        },
      },
    },
  });
});

afterAll(async () => {
  const prisma = await getPrismaClient();
  await prisma.peerSentVersion.deleteMany({ where: { submission_id: { in: submissionIds } } });
  await prisma.peerMessage.deleteMany({
    where: { direction: 'in', a_ref: { in: submissionIds } },
  });
});

describe('buildSubmitInput', () => {
  test('sends the version answered files, the work fields and the form as they are', async () => {
    const aRef = await newSubmission();
    const form = {
      template: 'test-form',
      version: 1,
      files: {
        certified: true,
        files: {
          'key/manuscript/paper.docx': { slot: 'manuscript', label: 'Main text' },
          'key/figures/figure.png': { slot: 'leave-out', label: 'Figure 1' },
        },
      },
      questions: { category: 'Developmental Biology' },
    };
    await addVersion(aRef, 'REJECTED');
    await addVersion(aRef, 'DRAFT');
    const versionId = await addVersion(aRef, 'PENDING', { form });
    const built = await buildSubmitInput(versionId, testData.context, signingStorage);
    expect(built).toEqual({
      aRef,
      version: 2,
      versionId,
      metadata: {
        work: {
          title: 'FGFR2/3 signaling in limb development',
          description: 'Limb buds',
          authors: ['Ana Ruiz'],
          author_details: [],
          date: '2026-11-24',
        },
        form,
      },
      files: [
        {
          name: 'paper.docx',
          label: 'Main text',
          slot: 'manuscript',
          url: `${SIGNED}/prv/key/manuscript/paper.docx`,
        },
      ],
    });
  });

  test('a version that was never submitted has nothing to send', async () => {
    const aRef = await newSubmission();
    const draftId = await addVersion(aRef, 'DRAFT');
    await expect(buildSubmitInput(draftId, testData.context, signingStorage)).rejects.toThrow();
  });
});

describe('ensureSentVersion', () => {
  test('keeps the exact text sent, and a second call finds it unchanged', async () => {
    const aRef = await newSubmission();
    const versionId = await addVersion(aRef, 'PENDING');
    const first = {
      aRef,
      versionId,
      version: 1,
      metadata: { zeta: 'last key first', a: { y: 1, b: 2 } },
      files: [],
    };
    const text = `{"aRef":"${aRef}","version":1,"metadata":{"zeta":"last key first","a":{"y":1,"b":2}},"files":[]}`;
    const saved = await ensureSentVersion(first, RECEIVER);
    const again = await ensureSentVersion({ ...first, metadata: { changed: true } }, RECEIVER);
    const row = await sentRow(versionId);
    expect(saved.body).toBe(text);
    expect(again.body).toBe(text);
    expect(row.body).toBe(text);
    expect(row).toMatchObject({ receiver_origin: RECEIVER, version: 1, last_applied_seq: 0 });
  });

  test('a version already sent to another receiver is refused, not answered', async () => {
    const { aRef, versionId } = await sentSubmission();
    const sending = ensureSentVersion(input(aRef, versionId), OTHER_RECEIVER);
    await expect(sending).rejects.toThrow(
      `Submission version ${versionId} was sent to ${RECEIVER}, not ${OTHER_RECEIVER}`,
    );
  });
});

describe('the sender store', () => {
  const store = () => createDbSenderStore(RECEIVER);

  async function findSent(aRef: string) {
    const found = await store().find(aRef);
    if (!found) {
      throw new Error(`${aRef} was not sent`);
    }
    return found;
  }

  test('recordMessage records a message once', async () => {
    const { aRef } = await sentSubmission();
    const received = message(aRef, 1);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const first = await store().recordMessage(received);
    const second = await store().recordMessage(received);
    expect([first, second]).toEqual([true, false]);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  test('a second message with a seq already recorded is not recorded, and says why', async () => {
    const { aRef } = await sentSubmission();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await store().recordMessage(message(aRef, 1));
    const other = await store().recordMessage(message(aRef, 1));
    expect(other).toBe(false);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  test('find answers the latest version sent, keeping the bId of the first', async () => {
    const { aRef } = await sentSubmission();
    const before = await findSent(aRef);
    await store().save({ ...before, bId: 'b-1' });
    const second = await addVersion(aRef, 'PENDING');
    await ensureSentVersion(input(aRef, second, 2), RECEIVER);
    const found = await store().find(aRef);
    expect(found).toEqual({
      aRef,
      bId: 'b-1',
      currentVersion: 2,
      lastAppliedSeq: { 1: 0, 2: 0 },
      notes: [],
    });
  });

  test('a submission sent to another partner is not found', async () => {
    const { aRef } = await sentSubmission();
    const found = await createDbSenderStore(OTHER_RECEIVER).find(aRef);
    expect(found).toBeNull();
  });

  test('notes read back once per version after saving twice', async () => {
    const { aRef } = await sentSubmission();
    const second = await addVersion(aRef, 'PENDING');
    await ensureSentVersion(input(aRef, second, 2), RECEIVER);
    const one = { version: 1, at: '2026-11-24T10:00:00.000Z', text: 'Receipt confirmed' };
    const two = { version: 2, at: '2026-11-24T11:00:00.000Z', text: 'In screening' };
    const notes = [
      { ...one, detail: null, flagged: false },
      { ...two, detail: 'from staff', flagged: true },
    ];
    const found = await findSent(aRef);
    await store().save({ ...found, notes });
    const saved = await findSent(aRef);
    await store().save(saved);
    const after = await findSent(aRef);
    expect(after.notes).toEqual(notes);
    const [firstVersionId] = await sentVersionIds(aRef);
    const firstRow = await sentRow(firstVersionId);
    expect(firstRow.notes).toEqual([notes[0]]);
  });

  test('a note for a version not sent yet is kept once after that version is sent', async () => {
    const { aRef } = await sentSubmission();
    const second = await addVersion(aRef, 'PENDING');
    await ensureSentVersion(input(aRef, second, 2), RECEIVER);
    const early = {
      version: 3,
      at: '2026-11-24T12:00:00.000Z',
      text: 'Message for version 3, which was never sent',
      detail: null,
      flagged: true,
    };
    const found = await findSent(aRef);
    await store().save({ ...found, notes: [early] });
    const third = await addVersion(aRef, 'PENDING');
    await ensureSentVersion(input(aRef, third, 3), RECEIVER);
    const saved = await findSent(aRef);
    await store().save(saved);
    const after = await findSent(aRef);
    expect(after.notes).toEqual([early]);
  });

  test('save raises the last applied seq and never lowers it', async () => {
    const { aRef, versionId } = await sentSubmission();
    const found = await findSent(aRef);
    await store().save({ ...found, lastAppliedSeq: { 1: 3 } });
    await store().save({ ...found, lastAppliedSeq: { 1: 2 } });
    const row = await sentRow(versionId);
    expect(row.last_applied_seq).toBe(3);
  });
});

describe('the sender workflow', () => {
  const port = () => createDbSenderWorkflow(workflow);
  const ordered = (seq: number, version = 1) => ({ note: null, data: {}, order: { version, seq } });

  test('seq 3 then seq 2 leaves the status from seq 3 and answers stale for seq 2', async () => {
    const { aRef, versionId } = await sentSubmission();
    const third = await port().transition(aRef, 'request_new_version', ordered(3));
    const second = await port().transition(aRef, 'confirm_receipt', ordered(2));
    expect(third).toEqual({ ok: true, state: 'NEW_VERSION_REQUESTED' });
    expect(second).toEqual({ ok: false, reason: 'stale' });
    const status = await statusOf(versionId);
    expect(status).toBe('NEW_VERSION_REQUESTED');
    const row = await sentRow(versionId);
    expect(row.last_applied_seq).toBe(3);
  });

  test('seq 3 and seq 2 at once end on the status from seq 3', async () => {
    const { aRef, versionId } = await sentSubmission();
    const results = await Promise.all([
      port().transition(aRef, 'request_new_version', ordered(3)),
      port().transition(aRef, 'confirm_receipt', ordered(2)),
    ]);
    const status = await statusOf(versionId);
    const row = await sentRow(versionId);
    expect(status).toBe('NEW_VERSION_REQUESTED');
    expect(row.last_applied_seq).toBe(3);
    expect(results[0]).toEqual({ ok: true, state: 'NEW_VERSION_REQUESTED' });
  });

  test('a refused transition leaves the status and the last applied seq as they were', async () => {
    const { aRef, versionId } = await sentSubmission();
    const refused = await port().transition(aRef, 'publish', ordered(1));
    expect(refused).toEqual({ ok: false, reason: 'wrong-state' });
    const row = await sentRow(versionId);
    expect(row.last_applied_seq).toBe(0);
    const status = await statusOf(versionId);
    expect(status).toBe('PENDING');
  });

  test('a message moves the version it was sent for, not a newer one not yet sent', async () => {
    const { aRef, versionId } = await sentSubmission();
    const newer = await addVersion(aRef, 'PENDING');
    const moved = await port().transition(aRef, 'confirm_receipt', ordered(1));
    expect(moved).toEqual({ ok: true, state: 'RECEIPT_CONFIRMED' });
    const sent = await statusOf(versionId);
    const notSent = await statusOf(newer);
    expect([sent, notSent]).toEqual(['RECEIPT_CONFIRMED', 'PENDING']);
  });

  test('without an order the latest submitted version moves, and state reads it', async () => {
    const { aRef } = await sentSubmission();
    await addVersion(aRef, 'DRAFT');
    const moved = await port().transition(aRef, 'confirm_receipt');
    const state = await port().state(aRef);
    expect(moved).toEqual({ ok: true, state: 'RECEIPT_CONFIRMED' });
    expect(state).toBe('RECEIPT_CONFIRMED');
  });
});
