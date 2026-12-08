/* eslint-disable import/no-extraneous-dependencies */
import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { uuidv7 } from 'uuidv7';
import {
  FileMetadataSectionSchema,
  type Workflow,
  type WorkflowTransition,
} from '@curvenote/scms-core';
import {
  createDbReceiverStore,
  createDbReceiverWorkflow,
  dbCreateUserWithPrimaryLinkedAccount,
  getConfig,
  getPrismaClient,
  saveReceivedFile,
  type StorageBackend,
} from '@curvenote/scms-server';
import { createMockContext } from './helpers/mocks';

const TITLE = 'FGFR2/3 signaling in limb development';
const SENDER = 'https://sender.example';
const OTHER_SENDER = 'https://other-sender.example';

function transition(
  name: string,
  [from, to]: [string, string],
  message?: string,
): WorkflowTransition {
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
    ...(message ? { options: { message } } : {}),
  };
}

const workflow: Workflow = {
  version: 1,
  name: 'TEST_RECV',
  label: 'Test receiver',
  states: {},
  initialState: 'RECEIVED',
  transitions: [
    transition('process', ['RECEIVED', 'PROCESSED']),
    transition('start_screening', ['PROCESSED', 'IN_SCREENING'], 'in_screening'),
    transition('request_changes', ['IN_SCREENING', 'CHANGES_REQUESTED'], 'changes_requested'),
    transition('revise', ['CHANGES_REQUESTED', 'SUPERSEDED']),
  ],
};

const siteName = `test-recv-${uuidv7()}`;
const bIds: string[] = [];
let serviceAccountId: string;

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
  return id;
}

async function createReceivingSite() {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  const siteId = uuidv7();
  await prisma.site.create({
    data: {
      id: siteId,
      name: siteName,
      title: 'Test receiving site',
      private: false,
      date_created: now,
      date_modified: now,
      metadata: {},
      external: true,
      restricted: true,
      default_workflow: workflow.name,
      slug_strategy: 'NONE',
    },
  });
  await prisma.submissionKind.create({
    data: {
      id: uuidv7(),
      name: 'preprint',
      date_created: now,
      date_modified: now,
      default: true,
      content: {},
      site: { connect: { id: siteId } },
    },
  });
  await prisma.collection.create({
    data: {
      id: uuidv7(),
      name: 'direct',
      slug: `direct-${siteId}`,
      workflow: workflow.name,
      default: true,
      open: true,
      date_created: now,
      date_modified: now,
      content: {},
      site: { connect: { id: siteId } },
    },
  });
}

function head(peerOrigin = SENDER, aRef = uuidv7()) {
  const bId = uuidv7();
  bIds.push(bId);
  return { bId, aRef, peerOrigin };
}

function receivedVersion(version = 1) {
  return {
    version,
    idempotencyKey: uuidv7(),
    bodyHash: `hash-${uuidv7()}`,
    metadata: {
      work: { title: TITLE, authors: ['Ana Ruiz'], description: 'Limb buds' },
      form: { category: 'Developmental Biology' },
    },
    files: [
      {
        name: 'manuscript.docx',
        label: 'Manuscript',
        slot: 'manuscript',
        url: `${SENDER}/files/manuscript.docx`,
      },
    ],
    filesState: 'waiting' as const,
  };
}

async function receivedRows(bId: string) {
  const prisma = await getPrismaClient();
  const received = await prisma.peerReceivedSubmission.findUniqueOrThrow({ where: { id: bId } });
  const submission = await prisma.submission.findUniqueOrThrow({
    where: { id: received.submission_id },
    include: {
      work: { include: { versions: true, work_users: true } },
      versions: { orderBy: { date_created: 'asc' }, include: { work_version: true } },
    },
  });
  if (!submission.work) {
    throw new Error(`submission ${submission.id} has no work`);
  }
  return { received, submission, work: submission.work };
}

function storageWriting(written: Buffer[]) {
  return {
    ensureConnection: () => undefined,
    knownBucketFromCDN: () => 'prv',
    provider: {
      writeStream: async (_bucket: string, _id: string, stream: Readable) => {
        for await (const chunk of stream) {
          written.push(Buffer.from(chunk));
        }
      },
    },
  } as unknown as StorageBackend;
}

beforeAll(async () => {
  serviceAccountId = await ensureServiceAccount();
  await createReceivingSite();
});

afterEach(async () => {
  const prisma = await getPrismaClient();
  await prisma.peerMessage.deleteMany({ where: { b_id: { in: bIds } } });
});

describe('received submissions in the database', () => {
  const store = () => createDbReceiverStore({ name: siteName, workflow });

  test('the same key twice creates one submission and answers the same bId', async () => {
    const prisma = await getPrismaClient();
    const countSubmissions = () => prisma.submission.count({ where: { site: { name: siteName } } });
    const version = receivedVersion();
    const first = head();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const added = await store().addVersion(first, version);
    const before = await countSubmissions();
    const again = await store().addVersion(head(), version);
    const after = await countSubmissions();
    expect(added).toBe(true);
    expect(again).toBe(false);
    expect(after).toBe(before);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
    const known = await store().findByKey(version.idempotencyKey);
    expect(known?.submission.bId).toBe(first.bId);
  });

  test('a second aRef from another origin creates its own submission', async () => {
    const first = head(SENDER);
    const second = head(OTHER_SENDER, first.aRef);
    const one = await store().addVersion(first, receivedVersion());
    const other = await store().addVersion(second, receivedVersion());
    expect([one, other]).toEqual([true, true]);
    const firstRows = await receivedRows(first.bId);
    const secondRows = await receivedRows(second.bId);
    expect(firstRows.submission.id).not.toBe(secondRows.submission.id);
  });

  test('the work is titled from the received fields and owned by the service account', async () => {
    const received = head();
    await store().addVersion(received, receivedVersion());
    const { submission, work } = await receivedRows(received.bId);
    expect(work.versions[0].title).toBe(TITLE);
    expect(work.created_by_id).toBe(serviceAccountId);
    expect(work.work_users[0]).toMatchObject({
      user_id: serviceAccountId,
      role: 'OWNER',
    });
    expect(submission.submitted_by_id).toBe(serviceAccountId);
    expect(submission.versions[0].status).toBe('RECEIVED');
    expect(submission.versions[0].metadata).toMatchObject({
      form: { category: 'Developmental Biology' },
    });
  });

  test('a received version reads back with its files, and its files are claimed once', async () => {
    const received = head();
    const version = receivedVersion();
    await store().addVersion(received, version);
    const found = await store().findByBId(received.bId);
    expect(found).toEqual({ ...received, versions: [version] });
    const claimed = await store().claimFiles(received.bId, 1);
    const claimedAgain = await store().claimFiles(received.bId, 1);
    expect([claimed, claimedAgain]).toEqual([true, false]);
    await store().updateVersion(received.bId, { ...version, filesState: 'fetched' });
    const updated = await store().findByARef(SENDER, received.aRef);
    expect(updated?.versions[0].filesState).toBe('fetched');
  });

  test('a new body for a version whose files failed replaces its files and form', async () => {
    const received = head();
    const version = receivedVersion();
    await store().addVersion(received, version);
    const resent = {
      ...version,
      bodyHash: `hash-${uuidv7()}`,
      metadata: { ...version.metadata, form: { category: 'Genetics' } },
      files: [{ ...version.files[0], url: `${SENDER}/files/manuscript.docx?fresh=1` }],
    };
    await store().updateVersion(received.bId, resent);
    const found = await store().findByBId(received.bId);
    expect(found?.versions).toEqual([resent]);
    const { submission } = await receivedRows(received.bId);
    expect(submission.versions[0].metadata).toMatchObject({ form: { category: 'Genetics' } });
  });

  test('a version number already received is refused and leaves version 1 as it was', async () => {
    const received = head();
    await store().addVersion(received, receivedVersion(1));
    const port = createDbReceiverWorkflow(workflow);
    for (const name of ['process', 'start_screening', 'request_changes']) {
      await port.transition(received.bId, name);
    }
    const added = await store().addVersion(received, receivedVersion(1));
    expect(added).toBe(false);
    const { submission, work } = await receivedRows(received.bId);
    expect(submission.versions.map((version) => version.status)).toEqual(['CHANGES_REQUESTED']);
    expect(work.versions).toHaveLength(1);
  });

  test('a revision after request_changes joins the same submission and supersedes version 1', async () => {
    const received = head();
    await store().addVersion(received, receivedVersion(1));
    const port = createDbReceiverWorkflow(workflow);
    const started = await port.start(received.bId);
    expect(started).toBe('RECEIVED');
    await port.transition(received.bId, 'process');
    await port.transition(received.bId, 'start_screening');
    const changes = await port.transition(received.bId, 'request_changes', {
      note: 'Add the ethics statement',
      data: { notes: 'Add the ethics statement' },
    });
    expect(changes).toEqual({ ok: true, state: 'CHANGES_REQUESTED' });
    const revised = await port.transition(received.bId, 'revise');
    expect(revised).toEqual({ ok: true, state: 'SUPERSEDED' });
    const before = await port.state(received.bId);
    expect(before).toBe('CHANGES_REQUESTED');
    const added = await store().addVersion(received, receivedVersion(2));
    expect(added).toBe(true);
    const { submission, work } = await receivedRows(received.bId);
    expect(submission.versions.map((version) => version.status)).toEqual([
      'SUPERSEDED',
      'RECEIVED',
    ]);
    expect(work.versions).toHaveLength(2);
    const after = await port.state(received.bId);
    expect(after).toBe('RECEIVED');
  });

  test('revise is refused while the latest version is not waiting for changes', async () => {
    const received = head();
    await store().addVersion(received, receivedVersion(1));
    const port = createDbReceiverWorkflow(workflow);
    const revised = await port.transition(received.bId, 'revise');
    expect(revised).toEqual({ ok: false, reason: 'wrong-state' });
  });

  test('messages for one version are numbered 1 and 2 and claimed once when due', async () => {
    const received = head();
    const base = {
      type: 'in_screening',
      sentAt: new Date().toISOString(),
      aRef: received.aRef,
      bId: received.bId,
      version: 1,
      data: {},
    };
    const entry = { peerOrigin: SENDER, dueAt: Date.now() - 1000 };
    const first = await store().enqueue({ ...base, id: uuidv7() }, entry);
    const second = await store().enqueue({ ...base, id: uuidv7() }, entry);
    expect([first.message.seq, second.message.seq]).toEqual([1, 2]);
    const messages = await store().messagesFor(received.bId, 1);
    expect(messages).toEqual([first.message, second.message]);
    const claimed = await store().claimDue(Date.now());
    const mine = claimed.filter((item) => item.message.bId === received.bId);
    expect(mine.map((item) => item.state)).toEqual(['sending', 'sending']);
    const again = await store().claimDue(Date.now());
    expect(again.filter((item) => item.message.bId === received.bId)).toHaveLength(0);
    await store().updateEntry({ ...mine[0], state: 'sent', attempts: 1 });
    const outbox = await store().outbox();
    const sent = outbox.find((item) => item.message.id === first.message.id);
    expect(sent).toMatchObject({ state: 'sent', attempts: 1 });
  });
});

describe('messages stuck in sending', () => {
  const store = () => createDbReceiverStore({ name: siteName, workflow });
  const MINUTE = 60 * 1000;

  async function sendingSince(ago: number) {
    const received = head();
    const entry = { peerOrigin: SENDER, dueAt: Date.now() - ago };
    const added = await store().enqueue(
      {
        id: uuidv7(),
        type: 'in_screening',
        sentAt: new Date().toISOString(),
        aRef: received.aRef,
        bId: received.bId,
        version: 1,
        data: {},
      },
      entry,
    );
    const prisma = await getPrismaClient();
    await prisma.peerMessage.updateMany({
      where: { direction: 'out', message_id: added.message.id },
      data: { state: 'sending', date_modified: new Date(Date.now() - ago).toISOString() },
    });
    return added.message.id;
  }

  async function lastClaimed(messageId: string) {
    const prisma = await getPrismaClient();
    const row = await prisma.peerMessage.findFirstOrThrow({
      where: { direction: 'out', message_id: messageId },
    });
    return Date.parse(row.date_modified);
  }

  test('a message sending for 11 minutes is claimed again, one sending for 1 minute is not', async () => {
    const stuck = await sendingSince(11 * MINUTE);
    const busy = await sendingSince(MINUTE);
    const before = Date.now();
    await store().claimDue(before);
    const stuckClaimed = await lastClaimed(stuck);
    expect(stuckClaimed).toBeGreaterThanOrEqual(before - 1000);
    const busyClaimed = await lastClaimed(busy);
    expect(busyClaimed).toBeLessThan(before - 30 * 1000);
  });
});

describe('files stuck in fetching', () => {
  const store = () => createDbReceiverStore({ name: siteName, workflow });
  const MINUTE = 60 * 1000;

  async function fetchingSince(ago: number) {
    const received = head();
    await store().addVersion(received, receivedVersion());
    const prisma = await getPrismaClient();
    await prisma.peerReceivedVersion.updateMany({
      where: { received_submission_id: received.bId },
      data: { files_state: 'fetching', date_modified: new Date(Date.now() - ago).toISOString() },
    });
    return received.bId;
  }

  test('files fetching for 11 minutes are claimed again, files fetching for 1 minute are not', async () => {
    const stuck = await fetchingSince(11 * MINUTE);
    const busy = await fetchingSince(MINUTE);
    const claimedStuck = await store().claimFiles(stuck, 1);
    const claimedBusy = await store().claimFiles(busy, 1);
    expect([claimedStuck, claimedBusy]).toEqual([true, false]);
  });

  test('a fetch is settled once: a second settle, as fetched or failed, changes nothing', async () => {
    const bId = await fetchingSince(MINUTE);
    const first = await store().settleFiles(bId, 1, 'failed');
    const second = await store().settleFiles(bId, 1, 'fetched');
    expect([first, second]).toEqual([true, false]);
    const found = await store().findByBId(bId);
    expect(found?.versions[0].filesState).toBe('failed');
  });
});

describe('saveReceivedFile', () => {
  const store = () => createDbReceiverStore({ name: siteName, workflow });

  test('manuscript.docx lands in metadata.files with its slot and the md5 of the bytes', async () => {
    const received = head();
    const version = receivedVersion();
    await store().addVersion(received, version);
    const bytes = Buffer.from('the manuscript bytes');
    const written: Buffer[] = [];
    const response = new Response(bytes, {
      headers: { 'content-type': 'application/vnd.openxmlformats; charset=binary' },
    });
    const saved = await saveReceivedFile(
      createMockContext(),
      { bId: received.bId, file: version.files[0], index: 0, response },
      storageWriting(written),
    );
    expect(saved).toBe(true);
    expect(Buffer.concat(written).equals(bytes)).toBe(true);
    const { submission } = await receivedRows(received.bId);
    const workVersion = submission.versions[0].work_version;
    const files = (workVersion.metadata as { files: Record<string, unknown> }).files;
    const path = `${workVersion.cdn_key}/manuscript/0/manuscript.docx`;
    expect(files[path]).toMatchObject({
      name: 'manuscript.docx',
      label: 'Manuscript',
      slot: 'manuscript',
      path,
      size: bytes.byteLength,
      type: 'application/vnd.openxmlformats',
      md5: createHash('md5').update(bytes).digest('hex'),
    });
  });

  test('a long label is cut to 100 characters and dot names stay inside the work version', async () => {
    const received = head();
    await store().addVersion(received, receivedVersion());
    const file = { name: '../..', label: 'L'.repeat(150), slot: '..', url: `${SENDER}/files/x` };
    const response = new Response('bytes');
    const saved = await saveReceivedFile(
      createMockContext(),
      { bId: received.bId, file, index: 0, response },
      storageWriting([]),
    );
    expect(saved).toBe(true);
    const { submission } = await receivedRows(received.bId);
    const workVersion = submission.versions[0].work_version;
    const parsed = FileMetadataSectionSchema.safeParse(workVersion.metadata);
    expect(parsed.success).toBe(true);
    const paths = Object.keys(parsed.data?.files ?? {});
    expect(paths).toEqual([`${workVersion.cdn_key}/_/0/_`]);
    expect(parsed.data?.files?.[paths[0]].label).toBe('L'.repeat(100));
  });

  test('two files with the same name in the same slot are both kept', async () => {
    const received = head();
    const version = receivedVersion();
    await store().addVersion(received, version);
    const file = version.files[0];
    for (const [index, text] of ['first', 'second'].entries()) {
      const response = new Response(text);
      const saved = await saveReceivedFile(
        createMockContext(),
        { bId: received.bId, file, index, response },
        storageWriting([]),
      );
      expect(saved).toBe(true);
    }
    const { submission } = await receivedRows(received.bId);
    const workVersion = submission.versions[0].work_version;
    const files = (workVersion.metadata as { files: Record<string, { md5: string }> }).files;
    const md5 = (text: string) => createHash('md5').update(text).digest('hex');
    expect(Object.values(files).map((entry) => entry.md5)).toEqual([md5('first'), md5('second')]);
  });

  test('a storage error is logged with the file name and answers false', async () => {
    const received = head();
    const version = receivedVersion();
    await store().addVersion(received, version);
    const failing = {
      ensureConnection: () => undefined,
      knownBucketFromCDN: () => 'prv',
      provider: {
        writeStream: async () => {
          throw new Error('bucket unavailable');
        },
      },
    } as unknown as StorageBackend;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const saved = await saveReceivedFile(
      createMockContext(),
      { bId: received.bId, file: version.files[0], index: 0, response: new Response('bytes') },
      failing,
    );
    expect(saved).toBe(false);
    expect(String(log.mock.calls[0][0])).toContain('manuscript.docx');
    log.mockRestore();
  });
});
