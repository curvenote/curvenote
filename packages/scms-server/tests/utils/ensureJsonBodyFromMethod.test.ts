/* eslint-disable import/no-extraneous-dependencies */
/**
 * `ensureJsonBodyFromMethod` reads a JSON body only when the request's media type IS
 * `application/json` (the part before `;`, trimmed, any case). A type that only mentions
 * `application/json` in a parameter is refused. Every state-changing `/v1` route that reads a
 * JSON body goes through this helper.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { ensureJsonBodyFromMethod } from '../../src/utils.server.js';
import { caught } from '../../src/testing/index.js';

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
