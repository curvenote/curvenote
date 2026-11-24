// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { Response as ExpressResponse } from 'express';
import { RENEW_BEFORE_SECONDS, SCMSClient } from './client';

/**
 * The client renews a scoped job token (header `typ: scms-job+jwt`)
 * before a call when under 10 minutes remain, at `POST {baseUrl}/jobs/<id>/token` with the token it
 * holds, and sends the new one from then on. A legacy handshake (no `typ`) is never renewed, so a
 * worker on the old flow is untouched. A failed renewal keeps the old token and logs only the
 * status. The client never verifies a token (it has no key), so these are unsigned JWT-shaped
 * strings.
 */

const SCMS = 'https://scms.test';
const JOB_URL = `${SCMS}/v1/jobs/job-1`;
const STATUS_URL = `${SCMS}/v1/sites/test-site/submissions/sub-1/status`;

function b64(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** A job token shape: `typ: scms-job+jwt`, expiring `secondsLeft` from now. */
function jobToken(secondsLeft: number, marker = 'held'): string {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'EdDSA', typ: 'scms-job+jwt', kid: 'k' })}.${b64({
    act: { sub: 'job:job-1' },
    iat: now - 3000,
    exp: now + secondsLeft,
    jti: marker,
  })}.sig-${marker}`;
}

/** A legacy handshake shape: HS256, no `typ`. */
function legacyToken(secondsLeft: number): string {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'HS256' })}.${b64({ aud: 'CONVERTER_TASK', jobId: 'job-1', exp: now + secondsLeft })}.sig`;
}

function expressRes(): ExpressResponse {
  const res: any = { headersSent: false };
  res.status = vi.fn(() => res);
  res.send = vi.fn(() => {
    res.headersSent = true;
    return res;
  });
  return res as ExpressResponse;
}

type Call = { url: URL; method: string; headers: Headers; body?: string };

describe('SCMSClient job token renewal', () => {
  let calls: Call[];
  let renewal: { status: number; body?: unknown };
  const renewed = jobToken(3600, 'renewed');
  const prevRewrite = process.env.TASK_CONVERTER_REWRITE_LOCALHOST;
  const logs: string[] = [];

  beforeEach(() => {
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = '0';
    calls = [];
    logs.length = 0;
    renewal = { status: 200, body: { token: renewed, expires_at: 0 } };
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      });
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        const method = (init?.method ?? 'GET').toUpperCase();
        calls.push({
          url,
          method,
          headers: new Headers(init?.headers),
          body: typeof init?.body === 'string' ? init.body : undefined,
        });
        if (url.pathname === '/v1/jobs/job-1/token') {
          return Response.json(renewal.body ?? {}, { status: renewal.status });
        }
        return new Response('{}', { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = prevRewrite;
  });

  it('renews before at most 10 minutes are left', () => {
    expect(RENEW_BEFORE_SECONDS).toBe(600);
  });

  it('renews when 9 minutes remain and uses the new token next', async () => {
    const held = jobToken(9 * 60);
    const client = new SCMSClient(JOB_URL, STATUS_URL, held);
    await client.jobs.running(expressRes(), 'running');

    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'POST /v1/jobs/job-1/token',
      'PATCH /v1/jobs/job-1',
    ]);
    expect(calls[1].headers.get('authorization')).toBe(`Bearer ${renewed}`);
    expect(client.currentToken()).toBe(renewed);

    // Every later SCMS call sends the new token, and does not renew again
    await client.works.mergeContainsIntoWorkAndVersion('work-1', 'wv-1', ['figures']);
    await client.submissions.putStatus('PUBLISHED', 'user-1', expressRes());
    const after = calls.slice(2);
    expect(after.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'PATCH /v1/works/work-1/versions/wv-1/contains',
      'PUT /v1/sites/test-site/submissions/sub-1/status',
    ]);
    for (const c of after) expect(c.headers.get('authorization')).toBe(`Bearer ${renewed}`);
  });

  it('does not renew at 11 minutes', async () => {
    const held = jobToken(11 * 60);
    const client = new SCMSClient(JOB_URL, STATUS_URL, held);
    await client.jobs.running(expressRes(), 'running');
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(['PATCH /v1/jobs/job-1']);
    expect(calls[0].headers.get('authorization')).toBe(`Bearer ${held}`);
  });

  it('ensureFreshToken takes the time to judge by (seconds)', async () => {
    const held = jobToken(3600);
    const client = new SCMSClient(JOB_URL, STATUS_URL, held);
    const now = Math.floor(Date.now() / 1000);
    await client.ensureFreshToken(now + 55 * 60);
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'POST /v1/jobs/job-1/token',
    ]);
    expect(client.currentToken()).toBe(renewed);
  });

  it('never renews a legacy handshake (no typ)', async () => {
    const held = legacyToken(60);
    const client = new SCMSClient(JOB_URL, STATUS_URL, held);
    await client.jobs.running(expressRes(), 'running');
    await client.ensureFreshToken(Math.floor(Date.now() / 1000) + 3600);
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(['PATCH /v1/jobs/job-1']);
    expect(client.currentToken()).toBe(held);
    expect(client.handshake).toBe(held);
  });

  it('keeps the old token when renewal answers 401, and logs only the status', async () => {
    renewal = { status: 401 };
    const held = jobToken(5 * 60);
    const client = new SCMSClient(JOB_URL, STATUS_URL, held);
    await client.jobs.running(expressRes(), 'running');
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'POST /v1/jobs/job-1/token',
      'PATCH /v1/jobs/job-1',
    ]);
    expect(calls[1].headers.get('authorization')).toBe(`Bearer ${held}`);
    expect(client.currentToken()).toBe(held);
    expect(logs.some((line) => line.includes('[scms-tasks] renewal failed 401'))).toBe(true);
  });

  it('keeps the old token when renewal throws or answers without a token', async () => {
    const held = jobToken(5 * 60);
    renewal = { status: 200, body: { nope: true } };
    const client = new SCMSClient(JOB_URL, STATUS_URL, held);
    await client.ensureFreshToken();
    expect(client.currentToken()).toBe(held);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    await expect(client.ensureFreshToken()).resolves.toBeUndefined();
    expect(client.currentToken()).toBe(held);
  });

  it('renewal request goes to {baseUrl}/jobs/<id>/token with the current token', async () => {
    const held = jobToken(60);
    const client = new SCMSClient(JOB_URL, STATUS_URL, held);
    await client.ensureFreshToken();
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.method).toBe('POST');
    expect(call.url.href).toBe(`${SCMS}/v1/jobs/job-1/token`);
    expect(call.headers.get('authorization')).toBe(`Bearer ${held}`);
  });

  it('the files PATCH renews first and sends the new token; the job URL can carry a trailing slash', async () => {
    const held = jobToken(60);
    const client = new SCMSClient(`${JOB_URL}/`, STATUS_URL, held);
    await client.works.addFilesToWorkVersion('work-1', 'wv-1', [
      {
        name: 'a.pdf',
        size: 1,
        type: 'application/pdf',
        path: 'a.pdf',
        md5: 'abc',
        uploadDate: '2026-11-14T00:00:00.000Z',
        slot: 'pdf',
      },
    ]);
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'POST /v1/jobs/job-1/token',
      'PATCH /v1/works/work-1/versions/wv-1/files',
    ]);
    expect(calls[1].headers.get('authorization')).toBe(`Bearer ${renewed}`);
  });

  it('two calls at once renew once', async () => {
    const held = jobToken(60);
    const client = new SCMSClient(JOB_URL, STATUS_URL, held);
    await Promise.all([client.ensureFreshToken(), client.ensureFreshToken()]);
    expect(calls.filter((c) => c.url.pathname.endsWith('/token'))).toHaveLength(1);
  });

  it('never logs a token', async () => {
    const held = jobToken(60);
    const client = new SCMSClient(JOB_URL, STATUS_URL, held);
    await client.jobs.running(expressRes(), 'running');
    renewal = { status: 403 };
    const second = new SCMSClient(JOB_URL, STATUS_URL, jobToken(60, 'second'));
    await second.ensureFreshToken();
    const text = logs.join('\n');
    expect(text).not.toContain(held);
    expect(text).not.toContain(renewed);
    expect(text).not.toContain('sig-');
  });

  it('loggingOnlyMode makes no renewal request', async () => {
    const client = new SCMSClient(JOB_URL, STATUS_URL, jobToken(60), { loggingOnlyMode: true });
    await client.jobs.running(expressRes(), 'running');
    await client.ensureFreshToken();
    expect(calls).toEqual([]);
  });
});
