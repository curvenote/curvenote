import { expect, test } from 'bun:test';
import { FileUnavailable } from '../src/index.js';
import { A, B, createHarness, recordingTransaction, submitBody } from './fixtures.js';

test('fetched files store the version as fetched and send received signed by B', async () => {
  const h = createHarness();
  const bId = await h.submit();
  const now = h.clock.now();
  await h.receiver.fetchFiles(bId);
  const stored = await h.store.findByBId(bId);
  const outbox = await h.store.outbox();
  expect(stored?.versions[0]?.filesState).toBe('fetched');
  expect(h.a.webhooks).toEqual([
    {
      issuer: B,
      message: {
        id: 'msg_1',
        type: 'received',
        seq: 1,
        sentAt: new Date(now).toISOString(),
        aRef: 'sub_1',
        bId,
        version: 1,
        data: {},
      },
    },
  ]);
  expect(outbox.map((entry) => entry.state)).toEqual(['sent']);
});

test('a file answering 404 fails the version and sends an error naming it', async () => {
  const h = createHarness();
  const files = [
    { name: 'paper.pdf', label: 'Manuscript', slot: 'manuscript', url: `${A}/files/1` },
    { name: 'data.csv', label: 'Data', slot: 'data', url: `${A}/files/2` },
  ];
  const bId = await h.submit(submitBody({ files }));
  h.a.fileStatus['/files/2'] = 404;
  await h.receiver.fetchFiles(bId);
  const stored = await h.store.findByBId(bId);
  expect(stored?.versions[0]?.filesState).toBe('failed');
  expect(h.a.webhooks.map((item) => item.message)).toEqual([
    expect.objectContaining({
      type: 'error',
      seq: 1,
      version: 1,
      data: { code: 'file_fetch_failed', message: 'data.csv could not be fetched' },
    }),
  ]);
});

test('a file URL that does not answer leaves the files waiting for the next try', async () => {
  const h = createHarness();
  const files = [
    { name: 'paper.pdf', label: 'Manuscript', slot: 'manuscript', url: 'https://gone.example/1' },
  ];
  const bId = await h.submit(submitBody({ files }));
  const run = h.receiver.fetchFiles(bId);
  await expect(run).rejects.toBeInstanceOf(FileUnavailable);
  const stored = await h.store.findByBId(bId);
  expect(stored?.versions[0]?.filesState).toBe('waiting');
  expect(h.a.webhooks).toEqual([]);
});

test('a file answering 503 or 429 leaves the files waiting and sends nothing', async () => {
  for (const status of [503, 429]) {
    const h = createHarness();
    const bId = await h.submit();
    h.a.fileStatus['/files/1'] = status;
    const run = h.receiver.fetchFiles(bId);
    await expect(run).rejects.toThrow('paper.pdf could not be fetched yet');
    const stored = await h.store.findByBId(bId);
    expect(stored?.versions[0]?.filesState).toBe('waiting');
    expect(h.a.webhooks).toEqual([]);
  }
});

test('files left waiting by a 503 are fetched on the next try', async () => {
  const h = createHarness();
  const bId = await h.submit();
  h.a.fileStatus['/files/1'] = 503;
  await h.receiver.fetchFiles(bId).catch(() => undefined);
  h.a.fileStatus['/files/1'] = 200;
  await h.receiver.fetchFiles(bId);
  const stored = await h.store.findByBId(bId);
  expect(stored?.versions[0]?.filesState).toBe('fetched');
  expect(h.a.webhooks.map((item) => item.message.type)).toEqual(['received']);
});

test('a file whose body breaks off after its headers leaves the files waiting', async () => {
  const broken = new ReadableStream({
    start(controller) {
      controller.error(new Error('connection reset'));
    },
  });
  const saved: string[] = [];
  const h = createHarness({
    fileTransport: async () => new Response(broken, { status: 200 }),
    saveFile: async ({ file }) => {
      saved.push(file.name);
      return true;
    },
  });
  const bId = await h.submit();
  const run = h.receiver.fetchFiles(bId);
  await expect(run).rejects.toBeInstanceOf(FileUnavailable);
  const stored = await h.store.findByBId(bId);
  expect(saved).toEqual([]);
  expect(stored?.versions[0]?.filesState).toBe('waiting');
  expect(h.a.webhooks).toEqual([]);
});

test('files are fetched through the file transport when there is one', async () => {
  const fetchedUrls: string[] = [];
  const h = createHarness({
    fileTransport: async (request) => {
      fetchedUrls.push(request.url);
      return new Response('file', { status: 200 });
    },
  });
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  const fileFetches = h.network.log().filter((exchange) => exchange.path.startsWith('/files/'));
  expect(fetchedUrls).toEqual([`${A}/files/1`]);
  expect(fileFetches).toEqual([]);
});

async function withFileUrl(h: ReturnType<typeof createHarness>, url: string): Promise<string> {
  const bId = await h.submit();
  const stored = await h.store.findByBId(bId);
  const version = stored?.versions[0];
  if (!version) {
    throw new Error('no version stored');
  }
  const files = version.files.map((file) => ({ ...file, url }));
  await h.store.updateVersion(bId, { ...version, files });
  return bId;
}

test('a stored file URL that is not a URL fails the version', async () => {
  const h = createHarness();
  const bId = await withFileUrl(h, 'not a url');
  await h.receiver.fetchFiles(bId);
  const stored = await h.store.findByBId(bId);
  expect(stored?.versions[0]?.filesState).toBe('failed');
  expect(h.a.webhooks.map((item) => item.message.type)).toEqual(['error']);
});

function refusingCredentials(): () => void {
  const original = globalThis.Request;
  class StrictRequest extends original {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      if (typeof input === 'string' && URL.canParse(input) && new URL(input).username) {
        throw new TypeError('Request cannot be constructed from a URL that includes credentials');
      }
      super(input, init);
    }
  }
  globalThis.Request = StrictRequest as typeof Request;
  return () => {
    globalThis.Request = original;
  };
}

test('a stored file URL that a Request refuses fails the version without throwing', async () => {
  const h = createHarness();
  const bId = await withFileUrl(h, `https://user:pw@a.example/files/1`);
  const restore = refusingCredentials();
  try {
    await h.receiver.fetchFiles(bId);
  } finally {
    restore();
  }
  const stored = await h.store.findByBId(bId);
  expect(stored?.versions[0]?.filesState).toBe('failed');
  expect(h.a.webhooks.map((item) => item.message.type)).toEqual(['error']);
});

test('files of a version that is no longer waiting are not fetched again', async () => {
  const h = createHarness();
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  await h.receiver.fetchFiles(bId);
  const outbox = await h.store.outbox();
  const fileFetches = h.network.log().filter((exchange) => exchange.path.startsWith('/files/'));
  expect(outbox).toHaveLength(1);
  expect(fileFetches).toHaveLength(1);
});

test('two fetches started together while the file is held fetch and report once', async () => {
  const h = createHarness();
  const bId = await h.submit();
  let release: () => void = () => {};
  h.a.fileGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = h.receiver.fetchFiles(bId);
  const second = h.receiver.fetchFiles(bId);
  await second;
  release();
  await first;
  const fileFetches = h.network.log().filter((exchange) => exchange.path.startsWith('/files/'));
  const types = h.a.webhooks.map((item) => item.message.type);
  expect(fileFetches).toHaveLength(1);
  expect(types).toEqual(['received']);
});

test('fetching files of an unknown submission does nothing', async () => {
  const h = createHarness();
  await h.receiver.fetchFiles('b_missing');
  const outbox = await h.store.outbox();
  expect(outbox).toEqual([]);
  expect(h.network.log()).toEqual([]);
});

test('a file the receiver cannot keep fails the version and sends an error naming it', async () => {
  const files = [
    { name: 'paper.pdf', label: 'Manuscript', slot: 'manuscript', url: `${A}/files/1` },
    { name: 'figure-1.png', label: 'Figure', slot: 'figure', url: `${A}/files/2` },
  ];
  const kept: string[] = [];
  const h = createHarness({
    saveFile: async ({ file, index }) => {
      kept.push(`${index} ${file.name}`);
      return file.name !== 'figure-1.png';
    },
  });
  const bId = await h.submit(submitBody({ files }));
  await h.receiver.fetchFiles(bId);
  const stored = await h.store.findByBId(bId);
  expect(kept).toEqual(['0 paper.pdf', '1 figure-1.png']);
  expect(stored?.versions[0]?.filesState).toBe('failed');
  expect(h.a.webhooks.map((item) => item.message)).toEqual([
    expect.objectContaining({
      type: 'error',
      data: { code: 'file_fetch_failed', message: 'figure-1.png could not be fetched' },
    }),
  ]);
});

test('a file the receiver fails to save by throwing fails the version and sends an error', async () => {
  const files = [
    { name: 'paper.pdf', label: 'Manuscript', slot: 'manuscript', url: `${A}/files/1` },
    { name: 'figure-1.png', label: 'Figure', slot: 'figure', url: `${A}/files/2` },
  ];
  const h = createHarness({
    saveFile: async ({ file }) => {
      if (file.name === 'figure-1.png') {
        throw new Error('storage down');
      }
      return true;
    },
  });
  const bId = await h.submit(submitBody({ files }));
  await h.receiver.fetchFiles(bId);
  const stored = await h.store.findByBId(bId);
  expect(stored?.versions[0]?.filesState).toBe('failed');
  expect(h.a.webhooks.map((item) => item.message)).toEqual([
    expect.objectContaining({
      type: 'error',
      data: { code: 'file_fetch_failed', message: 'figure-1.png could not be fetched' },
    }),
  ]);
});

test('fetched files and their received message share one transaction, sent after it', async () => {
  const calls: string[] = [];
  const h: ReturnType<typeof createHarness> = createHarness({
    transaction: recordingTransaction(() => h, calls),
  });
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  expect(calls).toEqual(['begin', 'enqueue received', 'commit with 0 sent']);
  expect(h.a.webhooks.map((item) => item.message.type)).toEqual(['received']);
});

test('a fetch that stopped midway is abandoned: the version fails and an error is sent', async () => {
  const h = createHarness();
  const bId = await h.submit();
  await h.store.claimFiles(bId, 1);
  const abandoned = await h.receiver.abandonFetch(bId);
  const stored = await h.store.findByBId(bId);
  expect(abandoned).toBe(true);
  expect(stored?.versions[0]?.filesState).toBe('failed');
  expect(h.a.webhooks.map((item) => [item.message.type, item.message.data])).toEqual([
    ['error', { code: 'file_fetch_failed', message: 'The files could not be fetched' }],
  ]);
});

test('a fetch that finished is not abandoned and sends nothing more', async () => {
  const h = createHarness();
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  const abandoned = await h.receiver.abandonFetch(bId);
  const stored = await h.store.findByBId(bId);
  expect(abandoned).toBe(false);
  expect(stored?.versions[0]?.filesState).toBe('fetched');
  expect(h.a.webhooks.map((item) => item.message.type)).toEqual(['received']);
});

test('a fetch that throws after claiming leaves the files for the next try', async () => {
  let failures = 1;
  const h = createHarness({
    wrapStore: (store) => ({
      ...store,
      settleFiles: async (bId, version, state) => {
        if (failures > 0) {
          failures -= 1;
          throw new Error('database down');
        }
        return store.settleFiles(bId, version, state);
      },
    }),
  });
  const bId = await h.submit();
  const first = h.receiver.fetchFiles(bId);
  await expect(first).rejects.toThrow('database down');
  const waiting = await h.store.findByBId(bId);
  expect(waiting?.versions[0]?.filesState).toBe('waiting');
  await h.receiver.fetchFiles(bId);
  const fetched = await h.store.findByBId(bId);
  expect(fetched?.versions[0]?.filesState).toBe('fetched');
  expect(h.a.webhooks.map((item) => item.message.type)).toEqual(['received']);
});

test('a fetch whose job died before it claimed the files is abandoned too', async () => {
  const h = createHarness();
  const bId = await h.submit();
  const abandoned = await h.receiver.abandonFetch(bId);
  const stored = await h.store.findByBId(bId);
  expect(abandoned).toBe(true);
  expect(stored?.versions[0]?.filesState).toBe('failed');
  expect(h.a.webhooks.map((item) => item.message.type)).toEqual(['error']);
});

test('a fetch abandoned while it was still running sends only the error', async () => {
  const h = createHarness();
  const bId = await h.submit();
  let release: () => void = () => {};
  h.a.fileGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const running = h.receiver.fetchFiles(bId);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await h.receiver.abandonFetch(bId);
  release();
  await running;
  const stored = await h.store.findByBId(bId);
  expect(stored?.versions[0]?.filesState).toBe('failed');
  expect(h.a.webhooks.map((item) => item.message.type)).toEqual(['error']);
});

function chunked(...chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  });
}

async function expectTooLarge(h: ReturnType<typeof createHarness>, bId: string, saved: string[]) {
  await h.receiver.fetchFiles(bId);
  const stored = await h.store.findByBId(bId);
  expect(saved).toEqual([]);
  expect(stored?.versions[0]?.filesState).toBe('failed');
  expect(h.a.webhooks.map((item) => item.message.data)).toEqual([
    { code: 'file_fetch_failed', message: 'paper.pdf is larger than the 3 byte limit' },
  ]);
}

test('a file whose declared length is over the limit fails the version without reading it', async () => {
  const saved: string[] = [];
  let read = false;
  const body = new ReadableStream(
    {
      pull() {
        read = true;
      },
    },
    { highWaterMark: 0 },
  );
  const h = createHarness({
    maxFileBytes: 3,
    fileTransport: async () => new Response(body, { headers: { 'content-length': '4' } }),
    saveFile: async ({ file }) => {
      saved.push(file.name);
      return true;
    },
  });
  const bId = await h.submit();
  await expectTooLarge(h, bId, saved);
  expect(read).toBe(false);
});

test('a file that grows past the limit while it downloads fails the version', async () => {
  const saved: string[] = [];
  const h = createHarness({
    maxFileBytes: 3,
    fileTransport: async () => new Response(chunked('fi', 'le')),
    saveFile: async ({ file }) => {
      saved.push(file.name);
      return true;
    },
  });
  const bId = await h.submit();
  await expectTooLarge(h, bId, saved);
});

test('a file exactly at the limit is saved', async () => {
  const h = createHarness({
    maxFileBytes: 4,
    fileTransport: async () => new Response(chunked('fi', 'le')),
  });
  const bId = await h.submit();
  await h.receiver.fetchFiles(bId);
  const stored = await h.store.findByBId(bId);
  expect(stored?.versions[0]?.filesState).toBe('fetched');
});
