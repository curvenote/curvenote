import { trySend, type SubmitFile } from '@curvenote/scms-peer';
import { enqueueStatus, flush } from './outbox.js';
import type { FileToSave, ReceiverDeps } from './receiver.js';
import type { ReceivedSubmission, ReceivedVersion, SettledFiles } from './store.js';
import { inTransaction } from './transaction.js';
import { latestVersion } from './versions.js';

export class FileUnavailable extends Error {
  override name = 'FileUnavailable';
}

const MAX_FILE_BYTES = 100 * 1024 * 1024;

const MEGABYTE = 1024 * 1024;

type FetchOutcome = 'saved' | 'retry' | 'refused' | 'too-large';

type Download = Response | 'too-large' | null;

type Unfetched = { file: SubmitFile; outcome: Exclude<FetchOutcome, 'saved'> };

function requestFor(url: string): Request | null {
  try {
    return new Request(url);
  } catch {
    return null;
  }
}

function answersLater(status: number): boolean {
  return status >= 500 || status === 429;
}

function declaresMoreThan(response: Response, maxBytes: number): boolean {
  return Number(response.headers.get('content-length')) > maxBytes;
}

async function readUpTo(body: ReadableStream<Uint8Array<ArrayBuffer>>, maxBytes: number) {
  const reader = body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return new Blob(chunks);
    }
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

async function downloaded(response: Response, maxBytes: number): Promise<Download> {
  if (declaresMoreThan(response, maxBytes)) {
    await response.body?.cancel();
    return 'too-large';
  }
  try {
    const body = response.body ? await readUpTo(response.body, maxBytes) : new Blob([]);
    if (!body) {
      return 'too-large';
    }
    const { status, statusText, headers } = response;
    return new Response(body, { status, statusText, headers });
  } catch {
    return null;
  }
}

function sizeLimit(maxBytes: number): string {
  if (maxBytes < MEGABYTE) {
    return `${maxBytes} byte`;
  }
  return `${Math.floor(maxBytes / MEGABYTE)} MB`;
}

async function saved(deps: ReceiverDeps, saving: FileToSave, response: Response) {
  try {
    const kept = await deps.saveFile(saving, response);
    return kept;
  } catch {
    return false;
  }
}

async function fetched(deps: ReceiverDeps, saving: FileToSave): Promise<FetchOutcome> {
  const request = requestFor(saving.file.url);
  if (!request) {
    return 'refused';
  }
  const transport = deps.fileTransport ?? deps.context.transport;
  const response = await trySend(transport, request);
  if (!response || answersLater(response.status)) {
    return 'retry';
  }
  if (!response.ok) {
    return 'refused';
  }
  const body = await downloaded(response, deps.maxFileBytes ?? MAX_FILE_BYTES);
  if (!body) {
    return 'retry';
  }
  if (body === 'too-large') {
    return 'too-large';
  }
  const kept = await saved(deps, saving, body);
  if (!kept) {
    return 'refused';
  }
  return 'saved';
}

async function firstUnfetched(
  deps: ReceiverDeps,
  bId: string,
  files: SubmitFile[],
): Promise<Unfetched | null> {
  for (const [index, file] of files.entries()) {
    const outcome = await fetched(deps, { bId, file, index });
    if (outcome !== 'saved') {
      return { file, outcome };
    }
  }
  return null;
}

const FETCH_ABANDONED = 'The files could not be fetched';

const UNSETTLED = new Set<ReceivedVersion['filesState']>(['waiting', 'fetching']);

type Fetched = {
  submission: ReceivedSubmission;
  latest: ReceivedVersion;
  failure: string | null;
};

async function recordFetch(deps: ReceiverDeps, { submission, latest, failure }: Fetched) {
  const { bId } = submission;
  const version = latest.version;
  let state: SettledFiles = 'fetched';
  if (failure) {
    state = 'failed';
  }
  const settled = await deps.store.settleFiles(bId, version, state);
  if (!settled) {
    return;
  }
  if (failure) {
    const data = { code: 'file_fetch_failed', message: failure };
    await enqueueStatus(deps, { submission, version, type: 'error', data });
    return;
  }
  await enqueueStatus(deps, { submission, version, type: 'received', data: {} });
}

export async function fetchFiles(deps: ReceiverDeps, bId: string): Promise<void> {
  const submission = await deps.store.findByBId(bId);
  if (!submission) {
    return;
  }
  const latest = latestVersion(submission);
  if (!latest) {
    return;
  }
  const claimed = await deps.store.claimFiles(bId, latest.version);
  if (!claimed) {
    return;
  }
  try {
    const unfetched = await firstUnfetched(deps, bId, latest.files);
    if (unfetched?.outcome === 'retry') {
      throw new FileUnavailable(`${unfetched.file.name} could not be fetched yet`);
    }
    let failure: string | null = null;
    if (unfetched?.outcome === 'too-large') {
      const limit = sizeLimit(deps.maxFileBytes ?? MAX_FILE_BYTES);
      failure = `${unfetched.file.name} is larger than the ${limit} limit`;
    } else if (unfetched) {
      failure = `${unfetched.file.name} could not be fetched`;
    }
    await inTransaction(deps, (scoped) => recordFetch(scoped, { submission, latest, failure }));
  } catch (error) {
    await deps.store.releaseFiles(bId, latest.version);
    throw error;
  }
  await flush(deps);
}

export async function abandonFetch(deps: ReceiverDeps, bId: string): Promise<boolean> {
  const submission = await deps.store.findByBId(bId);
  if (!submission) {
    return false;
  }
  const latest = latestVersion(submission);
  if (!latest || !UNSETTLED.has(latest.filesState)) {
    return false;
  }
  const failure = FETCH_ABANDONED;
  await inTransaction(deps, (scoped) => recordFetch(scoped, { submission, latest, failure }));
  await flush(deps);
  return true;
}
