/* eslint-disable import/no-extraneous-dependencies */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { uuidv7 } from 'uuidv7';
import type { ServerExtension, WorkflowTransition } from '@curvenote/scms-core';
import {
  createDbReceiverStore,
  dbCreateUserWithPrimaryLinkedAccount,
  getPrismaClient,
  isTransientJobError,
  peerDeliverHandler,
  peerFetchFilesHandler,
  peerStatusHandler,
  saveStatusText,
  setAppExtensions,
} from '@curvenote/scms-server';
import {
  answer,
  ensureServiceAccount,
  failMessageInserts,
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

const siteName = `test-recv-${uuidv7()}`;
const SENDER = `https://sender-${uuidv7()}.example`;

const startScreening = transition('start_screening', ['PROCESSED', 'IN_SCREENING'], 'in_screening');
const requestChanges = transition(
  'request_changes',
  ['IN_SCREENING', 'CHANGES_REQUESTED'],
  'changes_requested',
);

const workflow = workflowOf('TEST_PEER_RECV_JOBS', 'RECEIVED', [
  transition('process', ['RECEIVED', 'PROCESSED']),
  startScreening,
  requestChanges,
]);

const extension: ServerExtension = {
  id: 'test-peer-receiver',
  name: 'Test peer receiver',
  description: 'Receives peer submissions in tests',
  registerNavigation: () => [],
  getWorkflows: () => ({ workflows: [workflow] }),
  getPeerSites: () => [{ role: 'receiver', siteName }],
};

const bIds: string[] = [];
const restores: Array<() => Promise<void>> = [];
let screenerId: string;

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

async function received(status = 'RECEIVED') {
  const bId = uuidv7();
  bIds.push(bId);
  const store = createDbReceiverStore({ name: siteName, workflow });
  await store.addVersion(
    { bId, aRef: uuidv7(), peerOrigin: SENDER },
    {
      version: 1,
      idempotencyKey: uuidv7(),
      bodyHash: `hash-${uuidv7()}`,
      metadata: { work: { title: 'A paper', authors: ['Ana Ruiz'] }, form: {} },
      files: [{ name: 'paper.docx', label: 'Main text', slot: 'manuscript', url: `${SENDER}/f/1` }],
      filesState: 'waiting',
    },
  );
  const prisma = await getPrismaClient();
  const row = await prisma.peerReceivedVersion.findFirstOrThrow({
    where: { received_submission_id: bId },
  });
  await prisma.submissionVersion.update({
    where: { id: row.submission_version_id },
    data: { status },
  });
  return { bId, submissionVersionId: row.submission_version_id };
}

async function filesStateOf(bId: string) {
  const prisma = await getPrismaClient();
  const version = await prisma.peerReceivedVersion.findFirstOrThrow({
    where: { received_submission_id: bId },
  });
  return version.files_state;
}

async function startTransition(submissionVersionId: string, step: WorkflowTransition) {
  const payload = { submission_version_id: submissionVersionId, user_id: screenerId };
  const id = await queuedJob('PEER_STATUS', payload);
  const prisma = await getPrismaClient();
  await prisma.submissionVersion.update({
    where: { id: submissionVersionId },
    data: { transition: { ...step, state: { jobId: id } } },
  });
  return { id, job_type: 'PEER_STATUS', payload, invoked_by_id: screenerId };
}

async function outMessages(bId: string) {
  const prisma = await getPrismaClient();
  return prisma.peerMessage.findMany({ where: { direction: 'out', b_id: bId } });
}

async function statusTextOf(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  const { metadata } = await prisma.submissionVersion.findUniqueOrThrow({
    where: { id: submissionVersionId },
    select: { metadata: true },
  });
  return (metadata as { statusText?: unknown } | null)?.statusText;
}

const askedNotes = {
  transition: 'request_changes',
  fields: { notes: 'Add the ethics statement' },
};

async function scheduledDeliveries() {
  const jobs = await jobsFor('PEER_DELIVER');
  return jobs.filter((job) => job.status === 'SCHEDULED');
}

async function clearDeliveries() {
  const prisma = await getPrismaClient();
  await prisma.job.deleteMany({ where: { job_type: 'PEER_DELIVER' } });
}

beforeAll(async () => {
  await ensureServiceAccount();
  await createReceivingSite();
  setAppExtensions([extension]);
  screenerId = uuidv7();
  await dbCreateUserWithPrimaryLinkedAccount({
    id: screenerId,
    email: `screener-${screenerId}@example.com`,
    username: `screener-${screenerId}`,
    primaryProvider: 'local',
    displayName: 'Screener',
    profile: { id: screenerId },
  });
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  await prisma.peer.create({
    data: {
      id: uuidv7(),
      origin: SENDER,
      integration: 'submission-sender',
      status: 'ACTIVE',
      created_by_id: screenerId,
      date_created: now,
      date_modified: now,
    },
  });
});

beforeEach(clearDeliveries);

async function failInserts(failure: Parameters<typeof failMessageInserts>[0]) {
  const restore = await failMessageInserts(failure);
  restores.push(restore);
}

afterEach(async () => {
  vi.unstubAllGlobals();
  for (const restore of restores.splice(0)) {
    await restore();
  }
  const prisma = await getPrismaClient();
  await prisma.peerMessage.deleteMany({ where: { b_id: { in: bIds } } });
});

afterAll(async () => {
  const prisma = await getPrismaClient();
  await prisma.peer.deleteMany({ where: { origin: SENDER } });
  await prisma.job.deleteMany({ where: { job_type: { in: ['PEER_STATUS', 'PEER_FETCH_FILES'] } } });
  await clearDeliveries();
});

describe('PEER_STATUS', () => {
  test('a refused transition clears the transition, keeps the status and fails the job', async () => {
    const { submissionVersionId } = await received('RECEIVED');
    const job = await startTransition(submissionVersionId, requestChanges);
    const context = await jobContext();
    const result = await peerStatusHandler(context, job);
    expect(result.status).toBe('FAILED');
    expect(await statusOf(submissionVersionId)).toEqual({ status: 'RECEIVED', transition: null });
  });

  test('a delivery that fails still changes the status, and one PEER_DELIVER waits for its due time', async () => {
    fakeTransport([]);
    const { bId, submissionVersionId } = await received('PROCESSED');
    const job = await startTransition(submissionVersionId, startScreening);
    const context = await jobContext();
    const result = await peerStatusHandler(context, job);
    expect(result.status).toBe('COMPLETED');
    expect(await statusOf(submissionVersionId)).toEqual({
      status: 'IN_SCREENING',
      transition: null,
    });
    const [message] = await outMessages(bId);
    expect(message).toMatchObject({ type: 'in_screening', state: 'pending', attempts: 1 });
    await peerStatusHandler(context, job);
    const scheduled = await scheduledDeliveries();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].scheduled_at).toBe(message.due_at);
  });

  test('the status change is the clicking user’s', async () => {
    fakeTransport([answer(200)]);
    const { submissionVersionId } = await received('PROCESSED');
    const job = await startTransition(submissionVersionId, startScreening);
    const context = await jobContext();
    await peerStatusHandler(context, job);
    const last = await lastStatusChange(submissionVersionId);
    expect(last).toMatchObject({ status: 'IN_SCREENING', activity_by_id: screenerId });
  });
});

describe('PEER_STATUS with text the screener typed', () => {
  test('sends the text, keeps it on the status change and empties the slot', async () => {
    fakeTransport([answer(200)]);
    const { bId, submissionVersionId } = await received('IN_SCREENING');
    await saveStatusText(submissionVersionId, askedNotes);
    const job = await startTransition(submissionVersionId, requestChanges);
    const context = await jobContext();
    const result = await peerStatusHandler(context, job);
    expect(result.status).toBe('COMPLETED');
    const last = await lastStatusChange(submissionVersionId);
    expect(last?.data).toEqual({ note: 'Add the ethics statement' });
    const [message] = await outMessages(bId);
    expect(message).toMatchObject({
      type: 'changes_requested',
      data: { notes: 'Add the ethics statement' },
    });
    const slot = await statusTextOf(submissionVersionId);
    expect(slot).toBeUndefined();
  });

  test('text saved for another status change is not sent, and the slot is emptied', async () => {
    fakeTransport([answer(200)]);
    const { bId, submissionVersionId } = await received('PROCESSED');
    await saveStatusText(submissionVersionId, askedNotes);
    const job = await startTransition(submissionVersionId, startScreening);
    const context = await jobContext();
    const result = await peerStatusHandler(context, job);
    expect(result.status).toBe('COMPLETED');
    const last = await lastStatusChange(submissionVersionId);
    expect(last?.data).toBeNull();
    const [message] = await outMessages(bId);
    expect(message.type).toBe('in_screening');
    expect(message.data).toEqual({});
    const slot = await statusTextOf(submissionVersionId);
    expect(slot).toBeUndefined();
  });

  test('a refused status change empties the slot too', async () => {
    const { submissionVersionId } = await received('RECEIVED');
    await saveStatusText(submissionVersionId, askedNotes);
    const job = await startTransition(submissionVersionId, requestChanges);
    const context = await jobContext();
    const result = await peerStatusHandler(context, job);
    expect(result.status).toBe('FAILED');
    const slot = await statusTextOf(submissionVersionId);
    expect(slot).toBeUndefined();
  });
});

describe('PEER_FETCH_FILES cleaned up by JOB_FAILED_DEFAULT', () => {
  async function fetchStoppedMidway(filesState: string) {
    const { bId, submissionVersionId } = await received('RECEIVED');
    const prisma = await getPrismaClient();
    await prisma.peerReceivedVersion.updateMany({
      where: { received_submission_id: bId },
      data: { files_state: filesState },
    });
    const id = await queuedJob('PEER_FETCH_FILES', { b_id: bId });
    return { bId, submissionVersionId, id };
  }

  test('a fetch that died midway fails the version and reports file_fetch_failed', async () => {
    fakeTransport([answer(200)]);
    const { bId, submissionVersionId, id } = await fetchStoppedMidway('fetching');
    await runFailedDefault(id, 'PEER_FETCH_FILES');
    const filesState = await filesStateOf(bId);
    expect(filesState).toBe('failed');
    const after = await statusOf(submissionVersionId);
    expect(after.status).toBe('RECEIVED');
    const messages = await outMessages(bId);
    expect(messages.map((message) => [message.type, message.data])).toEqual([
      ['error', { code: 'file_fetch_failed', message: 'The files could not be fetched' }],
    ]);
  });

  test('a fetch whose job died before it claimed the files fails the version too', async () => {
    fakeTransport([answer(200)]);
    const { bId, id } = await fetchStoppedMidway('waiting');
    await runFailedDefault(id, 'PEER_FETCH_FILES');
    const filesState = await filesStateOf(bId);
    expect(filesState).toBe('failed');
    const messages = await outMessages(bId);
    expect(messages.map((message) => message.type)).toEqual(['error']);
  });

  test('a fetch that died after its files were fetched still moves the version to processed', async () => {
    const { bId, submissionVersionId, id } = await fetchStoppedMidway('fetched');
    await runFailedDefault(id, 'PEER_FETCH_FILES');
    const filesState = await filesStateOf(bId);
    expect(filesState).toBe('fetched');
    const after = await statusOf(submissionVersionId);
    expect(after.status).toBe('PROCESSED');
    const sent = await outMessages(bId);
    expect(sent).toEqual([]);
  });

  test('a fetch that died after the version was processed leaves it as it is', async () => {
    const { bId, submissionVersionId, id } = await fetchStoppedMidway('fetched');
    const prisma = await getPrismaClient();
    await prisma.submissionVersion.update({
      where: { id: submissionVersionId },
      data: { status: 'IN_SCREENING' },
    });
    await runFailedDefault(id, 'PEER_FETCH_FILES');
    const after = await statusOf(submissionVersionId);
    expect(after.status).toBe('IN_SCREENING');
    const sent = await outMessages(bId);
    expect(sent).toEqual([]);
  });
});

describe('PEER_STATUS cleaned up by JOB_FAILED_DEFAULT', () => {
  test('a PEER_STATUS that failed outside its handler has its transition cleared', async () => {
    const { submissionVersionId } = await received('PROCESSED');
    const job = await startTransition(submissionVersionId, startScreening);
    await runFailedDefault(job.id, 'PEER_STATUS');
    const after = await statusOf(submissionVersionId);
    expect(after).toEqual({ status: 'PROCESSED', transition: null });
  });
});

describe('PEER_FETCH_FILES', () => {
  test('a file that cannot be fetched leaves the version unprocessed and reports an error', async () => {
    fakeTransport([answer(404)]);
    const { bId, submissionVersionId } = await received('RECEIVED');
    const payload = { b_id: bId };
    const id = await queuedJob('PEER_FETCH_FILES', payload);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const context = await jobContext();
    const result = await peerFetchFilesHandler(context, {
      id,
      job_type: 'PEER_FETCH_FILES',
      payload,
    });
    log.mockRestore();
    expect(result.status).toBe('COMPLETED');
    const after = await statusOf(submissionVersionId);
    expect(after.status).toBe('RECEIVED');
    const filesState = await filesStateOf(bId);
    expect(filesState).toBe('failed');
    const [message] = await outMessages(bId);
    expect(message).toMatchObject({ type: 'error', state: 'pending' });
    expect(message.data).toMatchObject({ code: 'file_fetch_failed' });
    expect(await scheduledDeliveries()).toHaveLength(1);
  });

  async function fetchJob(bId: string) {
    const payload = { b_id: bId };
    const id = await queuedJob('PEER_FETCH_FILES', payload);
    return { id, job_type: 'PEER_FETCH_FILES', payload };
  }

  async function thrownBy(run: Promise<unknown>): Promise<unknown> {
    try {
      await run;
    } catch (error) {
      return error;
    }
    return null;
  }

  async function expectRetried(bId: string) {
    const context = await jobContext();
    const job = await fetchJob(bId);
    const error = await thrownBy(peerFetchFilesHandler(context, job));
    expect(isTransientJobError(error)).toBe(true);
    const filesState = await filesStateOf(bId);
    expect(filesState).toBe('waiting');
    const sent = await outMessages(bId);
    expect(sent).toEqual([]);
    return job;
  }

  test('a download that times out throws for the queue to retry: the files wait, no error is sent', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const timedOut = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw timedOut;
      }),
    );
    const { bId } = await received('RECEIVED');
    await expectRetried(bId);
    expect(timeout).toHaveBeenCalledWith(240_000);
    timeout.mockRestore();
  });

  test('a download answering 503 throws for the queue to retry the same way', async () => {
    fakeTransport([answer(503)]);
    const { bId } = await received('RECEIVED');
    await expectRetried(bId);
  });

  async function leftFetching(bId: string, minutesAgo: number) {
    const prisma = await getPrismaClient();
    const modified = new Date(Date.now() - minutesAgo * 60 * 1000).toISOString();
    await prisma.peerReceivedVersion.updateMany({
      where: { received_submission_id: bId },
      data: { files_state: 'fetching', date_modified: modified },
    });
  }

  test('a fetch still running elsewhere throws for the queue to retry and leaves it fetching', async () => {
    const { urls } = fakeTransport([]);
    const { bId } = await received('RECEIVED');
    await leftFetching(bId, 1);
    const context = await jobContext();
    const job = await fetchJob(bId);
    const error = await thrownBy(peerFetchFilesHandler(context, job));
    expect(isTransientJobError(error)).toBe(true);
    const filesState = await filesStateOf(bId);
    expect(filesState).toBe('fetching');
    expect(urls).toEqual([]);
    const sent = await outMessages(bId);
    expect(sent).toEqual([]);
  });

  test('a fetch left fetching 11 minutes ago is reclaimed and its files downloaded again', async () => {
    const { urls } = fakeTransport([answer(200)]);
    const { bId } = await received('RECEIVED');
    await leftFetching(bId, 11);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const context = await jobContext();
    const job = await fetchJob(bId);
    const result = await peerFetchFilesHandler(context, job);
    log.mockRestore();
    expect(result.status).toBe('COMPLETED');
    expect(urls[0]).toBe(`${SENDER}/f/1`);
    const filesState = await filesStateOf(bId);
    expect(filesState).toBe('failed');
    const messages = await outMessages(bId);
    expect(messages.map((message) => message.data)).toEqual([
      { code: 'file_fetch_failed', message: 'paper.docx could not be fetched' },
    ]);
  });

  test('a download still failing when the queue gives up fails the version and sends error', async () => {
    fakeTransport([answer(503), answer(200)]);
    const { bId } = await received('RECEIVED');
    const job = await expectRetried(bId);
    await runFailedDefault(job.id, 'PEER_FETCH_FILES');
    const filesState = await filesStateOf(bId);
    expect(filesState).toBe('failed');
    const messages = await outMessages(bId);
    expect(messages.map((message) => [message.type, message.data])).toEqual([
      ['error', { code: 'file_fetch_failed', message: 'The files could not be fetched' }],
    ]);
  });

  test('a second fetch for files already fetched while still received moves it to processed', async () => {
    const { bId, submissionVersionId } = await received('RECEIVED');
    const prisma = await getPrismaClient();
    await prisma.peerReceivedVersion.updateMany({
      where: { received_submission_id: bId },
      data: { files_state: 'fetched' },
    });
    const { urls } = fakeTransport([]);
    const payload = { b_id: bId };
    const id = await queuedJob('PEER_FETCH_FILES', payload);
    const context = await jobContext();
    const result = await peerFetchFilesHandler(context, {
      id,
      job_type: 'PEER_FETCH_FILES',
      payload,
    });
    expect(result.status).toBe('COMPLETED');
    expect(urls).toEqual([]);
    const after = await statusOf(submissionVersionId);
    expect(after.status).toBe('PROCESSED');
    const sent = await outMessages(bId);
    expect(sent).toEqual([]);
  });

  test('a second fetch for files already fetched and processed fetches nothing and sends no message', async () => {
    const { bId, submissionVersionId } = await received('PROCESSED');
    const prisma = await getPrismaClient();
    await prisma.peerReceivedVersion.updateMany({
      where: { received_submission_id: bId },
      data: { files_state: 'fetched' },
    });
    const { urls } = fakeTransport([]);
    const payload = { b_id: bId };
    const id = await queuedJob('PEER_FETCH_FILES', payload);
    const context = await jobContext();
    const result = await peerFetchFilesHandler(context, {
      id,
      job_type: 'PEER_FETCH_FILES',
      payload,
    });
    expect(result.status).toBe('COMPLETED');
    expect(urls).toEqual([]);
    expect((await statusOf(submissionVersionId)).status).toBe('PROCESSED');
    const sent = await outMessages(bId);
    expect(sent).toEqual([]);
  });
});

describe('a status change and its message commit together', () => {
  test('a message that cannot be written leaves the status as it was', async () => {
    fakeTransport([answer(200)]);
    const { bId, submissionVersionId } = await received('PROCESSED');
    const job = await startTransition(submissionVersionId, startScreening);
    await failInserts({ bId, times: 1, code: 'P0001' });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const context = await jobContext();
    const result = await peerStatusHandler(context, job);
    log.mockRestore();
    expect(result.status).toBe('FAILED');
    const after = await statusOf(submissionVersionId);
    expect(after).toEqual({ status: 'PROCESSED', transition: null });
    const sent = await outMessages(bId);
    expect(sent).toEqual([]);
  });

  test('a message number taken meanwhile is retried with its status change', async () => {
    fakeTransport([answer(200)]);
    const { bId, submissionVersionId } = await received('PROCESSED');
    const job = await startTransition(submissionVersionId, startScreening);
    await failInserts({ bId, times: 2, code: '23505' });
    const context = await jobContext();
    const result = await peerStatusHandler(context, job);
    expect(result.status).toBe('COMPLETED');
    const after = await statusOf(submissionVersionId);
    expect(after.status).toBe('IN_SCREENING');
    const messages = await outMessages(bId);
    expect(messages.map((message) => message.type)).toEqual(['in_screening']);
  });

  test('a failed fetch whose error cannot be written leaves the files for the next run', async () => {
    fakeTransport([answer(404), answer(404)]);
    const { bId } = await received('RECEIVED');
    const payload = { b_id: bId };
    const id = await queuedJob('PEER_FETCH_FILES', payload);
    await failInserts({ bId, times: 1, code: 'P0001' });
    const context = await jobContext();
    const job = { id, job_type: 'PEER_FETCH_FILES', payload };
    const run = peerFetchFilesHandler(context, job);
    await expect(run).rejects.toThrow('test insert failure');
    const stateAfterThrow = await filesStateOf(bId);
    expect(stateAfterThrow).toBe('waiting');
    const sent = await outMessages(bId);
    expect(sent).toEqual([]);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await peerFetchFilesHandler(context, job);
    log.mockRestore();
    const filesState = await filesStateOf(bId);
    expect(filesState).toBe('failed');
    const messages = await outMessages(bId);
    expect(messages.map((message) => message.type)).toEqual(['error']);
  });
});

describe('PEER_DELIVER', () => {
  test('delivers the due messages and schedules nothing when none are left', async () => {
    fakeTransport([answer(200)]);
    const { bId, submissionVersionId } = await received('PROCESSED');
    const job = await startTransition(submissionVersionId, startScreening);
    const context = await jobContext();
    await peerStatusHandler(context, job);
    await clearDeliveries();
    const prisma = await getPrismaClient();
    await prisma.peerMessage.updateMany({
      where: { b_id: bId },
      data: { state: 'pending', due_at: new Date(Date.now() - 1000).toISOString() },
    });
    const { urls } = fakeTransport([answer(200)]);
    const id = await queuedJob('PEER_DELIVER', {});
    const result = await peerDeliverHandler(context, {
      id,
      job_type: 'PEER_DELIVER',
      payload: {},
    });
    expect(result.status).toBe('COMPLETED');
    expect(urls).toContain(`${SENDER}/v1/peer/submission-sender/webhook`);
    const [message] = await outMessages(bId);
    expect(message.state).toBe('sent');
    expect(await scheduledDeliveries()).toHaveLength(0);
  });
});
