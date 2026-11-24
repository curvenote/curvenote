/**
 * `readTokenRouteBody` reads the optional body of a job token route
 * (renewal, `POST /v1/jobs/:jobId/token`, and exchange, `POST /v1/jobs/:jobId/token/exchange`). An
 * empty body, of any content type or none, reads as undefined, as the renewal route reads it;
 * anything else must be a JSON object. It is capped at
 * `api.jobsApiLimits.payload.maxBytes.tokenRoutes` (16 KiB): `off` (the default) reads the whole
 * body; `log` reports what `enforce` would refuse; `enforce`, or a caller's `enforce: true` (the
 * exchange), refuses with 413 before reading past the cap.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readTokenRouteBody } from '../../src/backend/limits/index.js';
import { caught, serializeArgs, testConfig } from '../../src/testing/index.js';

type Mode = 'off' | 'log' | 'enforce';

function config(mode: Mode | undefined, extra: Record<string, unknown> = {}) {
  return testConfig({
    api: { jobsApiLimits: mode === undefined ? undefined : { payload: { mode, ...extra } } } as any,
  });
}

function request(body: BodyInit | null, headers: Record<string, string> = {}) {
  return new Request('https://scms.test/v1/jobs/job-1/token?token=abc', {
    method: 'POST',
    headers,
    body,
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  } as RequestInit);
}

/** A body stream that fails the test if it is ever pulled. */
function neverRead() {
  return new ReadableStream<Uint8Array>(
    {
      pull() {
        throw new Error('the body was read');
      },
    },
    { highWaterMark: 0 },
  );
}

/** A stream of `chunks` chunks of `size` bytes, with its cancel spied. */
function chunked(chunks: number, size: number) {
  const cancel = vi.fn();
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent === chunks) {
        controller.close();
        return;
      }
      controller.enqueue(new TextEncoder().encode(' '.repeat(size)));
      sent += 1;
    },
    cancel,
  });
  return { stream, cancel };
}

async function statusOf(promise: Promise<unknown>) {
  const thrown = await caught(() => promise);
  if (thrown instanceof Response) return { status: thrown.status, body: await thrown.json() };
  if (thrown) throw thrown;
  return { status: 200, body: undefined };
}

const read = (req: Request, cfg: AppConfig, opts: { enforce?: boolean } = {}) =>
  readTokenRouteBody(req, { config: cfg, principal: 'job', ...opts });

/** `{"pad":"xxx…"}` of exactly `bytes` bytes. */
function objectOf(bytes: number) {
  return JSON.stringify({ pad: 'x'.repeat(bytes - '{"pad":""}'.length) });
}

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('readTokenRouteBody', () => {
  it.each(['off', 'log', 'enforce'] as const)(
    '%s: an empty or blank body, with or without a content type, reads as undefined',
    async (mode) => {
      for (const [body, headers] of [
        [null, {}],
        ['', {}],
        ['  \n', {}],
        ['', { 'Content-Type': 'application/json' }],
      ] as const) {
        expect(await read(request(body, headers), config(mode))).toBeUndefined();
      }
    },
  );

  it('off: a JSON object is parsed whatever the content type, and a 2 MiB body is read', async () => {
    expect(await read(request('{"authorization_details":[]}'), config(undefined))).toEqual({
      authorization_details: [],
    });
    const big = objectOf(2 * 1024 * 1024);
    expect(await read(request(big, { 'Content-Type': 'text/plain' }), config('off'))).toEqual(
      JSON.parse(big),
    );
  });

  it.each(['off', 'enforce'] as const)(
    '%s: bad JSON → 400 invalid request body; a non-object → 400',
    async (mode) => {
      expect(await statusOf(read(request('not json'), config(mode)))).toEqual({
        status: 400,
        body: { status: 400, message: 'invalid request body' },
      });
      for (const body of ['[]', '"x"', '1', 'null']) {
        expect((await statusOf(read(request(body), config(mode)))).status, body).toBe(400);
      }
    },
  );

  it('enforce: exactly 16 KiB is accepted; one byte over → 413', async () => {
    expect(await read(request(objectOf(16_384)), config('enforce'))).toBeDefined();
    expect(await statusOf(read(request(objectOf(16_385)), config('enforce')))).toEqual({
      status: 413,
      body: { status: 413, message: 'payload too large' },
    });
  });

  it('enforce: Content-Length over the cap → 413 and the body is never read', async () => {
    const req = request(neverRead(), { 'Content-Length': '20000' });
    expect((await statusOf(read(req, config('enforce')))).status).toBe(413);
  });

  it('enforce: a chunked body with no Content-Length over the cap → 413, reader cancelled', async () => {
    const { stream, cancel } = chunked(100, 1024);
    expect((await statusOf(read(request(stream), config('enforce')))).status).toBe(413);
    expect(cancel).toHaveBeenCalled();
  });

  it('enforce: the group cap is maxBytes.tokenRoutes', async () => {
    const small = config('enforce', { maxBytes: { tokenRoutes: 100 } });
    expect((await statusOf(read(request(objectOf(101)), small))).status).toBe(413);
    expect(await read(request(objectOf(100)), small)).toBeDefined();
  });

  it('enforce: true caps the body whatever the mode (off included)', async () => {
    for (const mode of [undefined, 'off', 'log'] as const) {
      expect(
        (await statusOf(read(request(objectOf(16_385)), config(mode), { enforce: true }))).status,
        String(mode),
      ).toBe(413);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('log: over the cap → parsed, one report with group tokenRoutes; the pathname only, no body', async () => {
    const body = JSON.stringify({ pad: 'secret-marker'.repeat(2000) });
    expect(await read(request(body), config('log'))).toEqual(JSON.parse(body));
    const lines = warn.mock.calls.map(serializeArgs);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('[jobs-api-limits]');
    expect(warn.mock.calls[0][1]).toMatchObject({
      limit: 'payload_bytes',
      mode: 'log',
      group: 'tokenRoutes',
      principal: 'job',
      route: { method: 'POST', path: '/v1/jobs/job-1/token' },
      max: 16_384,
    });
    expect(lines[0]).not.toContain('secret-marker');
    expect(lines[0]).not.toContain('token=abc');
  });

  it('off: nothing is reported', async () => {
    await read(request(objectOf(100_000)), config('off'));
    expect(warn).not.toHaveBeenCalled();
  });
});
