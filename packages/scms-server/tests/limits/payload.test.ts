/**
 * Payload limits on the jobs API. `readLimitedJsonBody` reads at most a configured
 * number of bytes (Content-Length first, then a count while streaming, so a missing or lying
 * Content-Length cannot get past it) and refuses deeply nested JSON; `checkMessageLength` caps a
 * job message. `off` (the default) answers exactly as `ensureJsonBodyFromMethod`; `log` records
 * what `enforce` would refuse and lets it through; `enforce` refuses in the documented error shape
 * (`{ status, message }`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkMessageLength,
  jsonDepth,
  payloadLimits,
  readLimitedJsonBody,
} from '../../src/backend/limits/index.js';
import { ensureJsonBodyFromMethod } from '../../src/utils.server.js';
import { caught, serializeArgs, testConfig } from '../../src/testing/index.js';

type Mode = 'off' | 'log' | 'enforce';

function config(mode: Mode | undefined, extra: Record<string, unknown> = {}) {
  return testConfig({
    api: { jobsApiLimits: mode === undefined ? undefined : { payload: { mode, ...extra } } } as any,
  });
}

const URL_WITH_QUERY = 'https://scms.test/v1/jobs?token=abc';

function jsonRequest(
  body: BodyInit | null,
  opts: { method?: string; contentType?: string | null; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.contentType !== null) headers['Content-Type'] = opts.contentType ?? 'application/json';
  return new Request(URL_WITH_QUERY, {
    method: opts.method ?? 'POST',
    headers,
    body,
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  } as RequestInit);
}

/** A stream of `chunks` chunks of `size` bytes of a JSON string body, with its cancel spied. */
function chunkedBody(chunks: number, size: number) {
  const cancel = vi.fn();
  let sent = 0;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent === 0) controller.enqueue(encoder.encode('"'));
      if (sent === chunks) {
        controller.enqueue(encoder.encode('"'));
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode('a'.repeat(size)));
      sent += 1;
    },
    cancel,
  });
  return { stream, cancel, pulled: () => sent };
}

function nested(depth: number): unknown {
  let value: unknown = 1;
  for (let i = 0; i < depth; i++) value = { a: value };
  return value;
}

async function statusOf(promise: Promise<unknown>) {
  const thrown = await caught(() => promise);
  if (thrown instanceof Response) return { status: thrown.status, body: await thrown.json() };
  if (thrown) throw thrown;
  return { status: 200, body: undefined };
}

const read = (request: Request, cfg: AppConfig, group: 'createJob' | 'updateJob' = 'createJob') =>
  readLimitedJsonBody(request, { methods: ['POST'], group, config: cfg, principal: 'user' });

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());
const reports = () =>
  warn.mock.calls.filter(([tag]) => tag === '[jobs-api-limits]').map(([, report]) => report);

describe('payloadLimits', () => {
  it('payloadLimits defaults: off, 256 KiB / 1 MiB / 16 KiB / 4 MiB, 32, 4,096', () => {
    for (const cfg of [config(undefined), config('off'), testConfig({ api: undefined } as any)]) {
      expect(payloadLimits(cfg)).toEqual({
        mode: 'off',
        maxBytes: {
          createJob: 262_144,
          updateJob: 1_048_576,
          tokenRoutes: 16_384,
          createWork: 4_194_304,
          jsonBody: 4_194_304,
        },
        maxDepth: 32,
        maxMessageChars: 4096,
      });
    }
    expect(payloadLimits(config('enforce', { maxBytes: { createJob: 10 } })).maxBytes).toEqual({
      createJob: 10,
      updateJob: 1_048_576,
      tokenRoutes: 16_384,
      createWork: 4_194_304,
      jsonBody: 4_194_304,
    });
    // An unknown mode reads as off
    expect(payloadLimits(config('loud' as Mode)).mode).toBe('off');
  });
});

describe('readLimitedJsonBody off', () => {
  it('off: same answers as ensureJsonBodyFromMethod for a good body, wrong method (405), wrong content type (400), bad JSON (400)', async () => {
    const cases: [string, () => Request][] = [
      ['good', () => jsonRequest(JSON.stringify({ job_type: 'CLI_CHECK', payload: {} }))],
      ['method', () => jsonRequest(JSON.stringify({}), { method: 'PUT' })],
      ['content type', () => jsonRequest(JSON.stringify({}), { contentType: 'text/plain' })],
      ['no content type', () => jsonRequest(JSON.stringify({}), { contentType: null })],
      ['bad json', () => jsonRequest('{not json')],
      ['empty', () => jsonRequest(null)],
    ];
    for (const [name, make] of cases) {
      const ours = await statusOf(read(make(), config('off')));
      const today = await statusOf(ensureJsonBodyFromMethod(make(), ['POST']));
      expect(ours, name).toEqual(today);
      const good = name === 'good';
      if (good) {
        expect(await read(make(), config('off'))).toEqual({ job_type: 'CLI_CHECK', payload: {} });
      }
    }
    expect((await statusOf(read(jsonRequest('{}', { method: 'PUT' }), config('off')))).status).toBe(
      405,
    );
  });

  it('off: a 2 MiB body is read', async () => {
    const big = { payload: { blob: 'x'.repeat(2 * 1024 * 1024) } };
    expect(await read(jsonRequest(JSON.stringify(big)), config('off'))).toEqual(big);
    expect(await read(jsonRequest(JSON.stringify(nested(100))), config(undefined))).toEqual(
      nested(100),
    );
    expect(reports()).toEqual([]);
  });
});

describe('readLimitedJsonBody enforce', () => {
  const small = (mode: Mode = 'enforce') => config(mode, { maxBytes: { createJob: 1024 } });

  it('enforce: Content-Length over the cap → 413 and the body is never read', async () => {
    const pull = vi.fn(() => {
      throw new Error('the body was read');
    });
    // highWaterMark 0: the stream pulls only when someone reads it, never on its own
    const request = jsonRequest(new ReadableStream({ pull }, { highWaterMark: 0 }), {
      headers: { 'Content-Length': '2048' },
    });
    const answer = await statusOf(read(request, small()));
    expect(answer).toEqual({ status: 413, body: { status: 413, message: 'payload too large' } });
    expect(pull).not.toHaveBeenCalled();
  });

  it('enforce: a chunked body with no Content-Length over the cap → 413, reader cancelled', async () => {
    const { stream, cancel, pulled } = chunkedBody(100, 256);
    const request = jsonRequest(stream);
    expect(request.headers.get('Content-Length')).toBeNull();
    expect((await statusOf(read(request, small()))).status).toBe(413);
    expect(cancel).toHaveBeenCalled();
    // It stopped soon after the cap, not at the end of the body
    expect(pulled()).toBeLessThan(10);
  });

  it('enforce: a lying Content-Length (small) with a large body → 413', async () => {
    const { stream } = chunkedBody(100, 256);
    const request = jsonRequest(stream, { headers: { 'Content-Length': '10' } });
    expect((await statusOf(read(request, small()))).status).toBe(413);
  });

  it('enforce: exactly the cap is accepted; one byte over is refused', async () => {
    // A JSON string of exactly 1024 bytes, then 1025
    const exact = JSON.stringify('a'.repeat(1022));
    expect(new TextEncoder().encode(exact).length).toBe(1024);
    expect(await read(jsonRequest(exact), small())).toBe('a'.repeat(1022));
    const over = JSON.stringify('a'.repeat(1023));
    expect((await statusOf(read(jsonRequest(over), small()))).status).toBe(413);
    // Bytes, not characters: 512 two-byte characters are 1024 bytes plus the quotes
    const wide = JSON.stringify('é'.repeat(512));
    expect((await statusOf(read(jsonRequest(wide), small()))).status).toBe(413);
  });

  it('enforce: depth 33 → 400; depth 32 → parsed', async () => {
    expect(await read(jsonRequest(JSON.stringify(nested(32))), config('enforce'))).toEqual(
      nested(32),
    );
    expect(
      await statusOf(read(jsonRequest(JSON.stringify(nested(33))), config('enforce'))),
    ).toEqual({
      status: 400,
      body: { status: 400, message: 'payload too deeply nested' },
    });
  });

  it('enforce keeps the method, content type and JSON checks', async () => {
    expect((await statusOf(read(jsonRequest('{}', { method: 'PUT' }), small()))).status).toBe(405);
    expect(
      (await statusOf(read(jsonRequest('{}', { contentType: 'text/plain' }), small()))).status,
    ).toBe(400);
    expect(await statusOf(read(jsonRequest('{oops'), small()))).toEqual({
      status: 400,
      body: { status: 400, message: 'invalid request body' },
    });
  });

  it('each group has its own cap', async () => {
    const cfg = config('enforce', { maxBytes: { createJob: 10, updateJob: 1000 } });
    const body = JSON.stringify({ status: 'RUNNING', message: 'hello world' });
    expect((await statusOf(read(jsonRequest(body), cfg, 'createJob'))).status).toBe(413);
    expect(await read(jsonRequest(body), cfg, 'updateJob')).toEqual(JSON.parse(body));
  });
});

describe('readLimitedJsonBody log', () => {
  it('log: over cap and too deep → parsed, one report each, with group, principal, observed and max', async () => {
    const cfg = config('log', { maxBytes: { createJob: 100 } });
    const body = JSON.stringify(nested(40));
    const bytes = new TextEncoder().encode(body).length;
    expect(bytes).toBeGreaterThan(100);
    expect(await read(jsonRequest(body), cfg)).toEqual(nested(40));
    expect(reports()).toEqual([
      {
        limit: 'payload_bytes',
        mode: 'log',
        route: { method: 'POST', path: '/v1/jobs' },
        group: 'createJob',
        principal: 'user',
        observed: bytes,
        max: 100,
      },
      {
        limit: 'payload_depth',
        mode: 'log',
        route: { method: 'POST', path: '/v1/jobs' },
        group: 'createJob',
        principal: 'user',
        observed: 33,
        max: 32,
      },
    ]);
  });

  it('log: an over-long Content-Length is reported once and the body read', async () => {
    const { stream } = chunkedBody(10, 100);
    const request = jsonRequest(stream, { headers: { 'Content-Length': '5000' } });
    const cfg = config('log', { maxBytes: { createJob: 100 } });
    expect(await read(request, cfg)).toBe('a'.repeat(1000));
    expect(reports()).toHaveLength(1);
    expect(reports()[0]).toMatchObject({ limit: 'payload_bytes', observed: 5000, max: 100 });
  });

  it('reports hold the pathname only and no body text', async () => {
    const cfg = config('log', { maxBytes: { createJob: 10 } });
    await read(jsonRequest(JSON.stringify({ note: 'secret-marker' })), cfg);
    const logged = warn.mock.calls.map(serializeArgs).join('\n');
    expect(logged).toContain('/v1/jobs');
    expect(logged).not.toContain('token=abc');
    expect(logged).not.toContain('abc');
    expect(logged).not.toContain('secret-marker');
  });
});

describe('jsonDepth', () => {
  it('counts nested objects and arrays; a scalar is 0', () => {
    expect(jsonDepth(1, 32)).toBe(0);
    expect(jsonDepth('x', 32)).toBe(0);
    expect(jsonDepth(null, 32)).toBe(0);
    expect(jsonDepth({}, 32)).toBe(1);
    expect(jsonDepth([], 32)).toBe(1);
    expect(jsonDepth({ a: [1, { b: 2 }] }, 32)).toBe(3);
    expect(jsonDepth(nested(32), 32)).toBe(32);
    expect(jsonDepth([[], [[[]]], {}], 32)).toBe(4);
  });

  it('jsonDepth of a 100,000-deep array does not overflow the stack', () => {
    const deep = JSON.parse(`${'['.repeat(100_000)}${']'.repeat(100_000)}`);
    expect(jsonDepth(deep, 32)).toBe(33);
  });
});

describe('checkMessageLength', () => {
  const route = new Request('https://scms.test/v1/jobs/job-1?x=1', { method: 'PATCH' });
  const long = 'm'.repeat(4097);
  const opts = (mode: Mode | undefined) => ({
    config: config(mode),
    route,
    principal: 'job' as const,
  });

  it('checkMessageLength: enforce 400 over 4,096 chars; log reports; off silent', async () => {
    expect(() => checkMessageLength('m'.repeat(4096), opts('enforce'))).not.toThrow();
    const thrown = (await caught(() => checkMessageLength(long, opts('enforce')))) as Response;
    expect(thrown).toBeInstanceOf(Response);
    expect(thrown.status).toBe(400);
    expect(await thrown.json()).toEqual({ status: 400, message: 'message too long' });

    expect(() => checkMessageLength(long, opts('log'))).not.toThrow();
    expect(reports()).toEqual([
      {
        limit: 'message_chars',
        mode: 'log',
        route: { method: 'PATCH', path: '/v1/jobs/job-1' },
        group: 'updateJob',
        principal: 'job',
        observed: 4097,
        max: 4096,
      },
    ]);
    warn.mockClear();
    for (const mode of ['off', undefined] as const) {
      expect(() => checkMessageLength(long, opts(mode))).not.toThrow();
    }
    expect(() => checkMessageLength(undefined, opts('enforce'))).not.toThrow();
    expect(reports()).toEqual([]);
    expect(warn.mock.calls.map(serializeArgs).join('\n')).not.toContain(long);
  });
});
