/* eslint-disable import/no-extraneous-dependencies */
/**
 * `ensureJsonBodyFromMethod` reads a JSON body only when the request's media type IS
 * `application/json` (the part before `;`, trimmed, any case). A type that only mentions
 * `application/json` in a parameter is refused. Every state-changing `/v1` route that reads a
 * JSON body goes through this helper.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { ensureJsonBodyFromMethod } from '../../src/utils.server.js';
import { DEFAULT_PAYLOAD_LIMITS } from '../../src/backend/limits/config.js';
import { caught, testConfig } from '../../src/testing/index.js';

function request(contentType: string | undefined, method = 'POST') {
  const headers: Record<string, string> = {};
  if (contentType !== undefined) headers['Content-Type'] = contentType;
  return new Request('https://scms.test/v1/jobs', {
    method,
    headers,
    body: JSON.stringify({ ok: true }),
  });
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ensureJsonBodyFromMethod: the content type', () => {
  test.each([
    'application/json',
    'application/json; charset=utf-8',
    'application/json;charset=UTF-8',
    'Application/JSON',
    ' application/json ',
  ])('%j is JSON: the body is read', async (contentType) => {
    expect(await ensureJsonBodyFromMethod(request(contentType), ['POST'])).toEqual({ ok: true });
  });

  test.each([
    'text/plain; a=application/json',
    'text/plain;application/json',
    'multipart/form-data; boundary=application/json',
    'application/x-www-form-urlencoded;x=application/json',
    'application/jsonx',
    'application/json-patch',
    'xapplication/json',
    'application/vnd.api+json',
    'text/plain',
    '',
  ])('%j is not JSON: 400, the body is not read', async (contentType) => {
    const req = request(contentType);
    const err = await caught(() => ensureJsonBodyFromMethod(req, ['POST']));
    expect(err).toBeInstanceOf(Response);
    expect((err as Response).status).toBe(400);
    expect(req.bodyUsed).toBe(false);
  });

  test('no content type: 400', async () => {
    const err = await caught(() => ensureJsonBodyFromMethod(request(undefined), ['POST']));
    expect((err as Response).status).toBe(400);
  });

  test('a method not accepted: 405 (unchanged)', async () => {
    const err = await caught(() =>
      ensureJsonBodyFromMethod(request('application/json', 'PUT'), ['POST']),
    );
    expect((err as Response).status).toBe(405);
  });
});

describe('ensureJsonBodyFromMethod: the body byte cap', () => {
  const over = DEFAULT_PAYLOAD_LIMITS.maxBytes.jsonBody + 1;

  test('a Content-Length over the cap: 413 and the body is never read', async () => {
    const pull = vi.fn(() => {
      throw new Error('the body was read');
    });
    const req = new Request('https://scms.test/v1/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(over) },
      body: new ReadableStream({ pull }, { highWaterMark: 0 }),
      duplex: 'half',
    } as RequestInit);
    const err = await caught(() => ensureJsonBodyFromMethod(req, ['POST']));
    expect((err as Response).status).toBe(413);
    expect(pull).not.toHaveBeenCalled();
  });

  test('a body that grows past the cap while streaming (no Content-Length): 413', async () => {
    const chunk = new TextEncoder().encode('a'.repeat(1024 * 1024));
    let sent = 0;
    const req = new Request('https://scms.test/v1/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: new ReadableStream<Uint8Array>({
        pull(controller) {
          sent += 1;
          controller.enqueue(chunk);
        },
      }),
      duplex: 'half',
    } as RequestInit);
    const err = await caught(() => ensureJsonBodyFromMethod(req, ['POST']));
    expect((err as Response).status).toBe(413);
    expect(sent).toBeLessThanOrEqual(5);
  });

  test('a body at the cap is still read', async () => {
    const body = { blob: 'x'.repeat(DEFAULT_PAYLOAD_LIMITS.maxBytes.jsonBody - 13) };
    const req = new Request('https://scms.test/v1/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(await ensureJsonBodyFromMethod(req, ['POST'])).toEqual(body);
  });

  test('the cap tunes from config api.jobsApiLimits.payload.maxBytes.jsonBody', async () => {
    const cfg = testConfig({
      api: { jobsApiLimits: { payload: { maxBytes: { jsonBody: 4 } } } } as any,
    });
    const err = await caught(() =>
      ensureJsonBodyFromMethod(request('application/json'), ['POST'], { config: cfg }),
    );
    expect((err as Response).status).toBe(413);
  });
});
