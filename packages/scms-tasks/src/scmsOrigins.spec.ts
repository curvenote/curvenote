// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request, Response as ExpressResponse } from 'express';
import { withPubSubHandler, type HandlerContext } from './pubSubHandler';
import { SCMSClient } from './client';

/**
 * Whoever can deliver a message to a worker chooses its `jobUrl`, `statusUrl`
 * and every other attribute. A token (the message's, an exchanged one or a renewed one) is sent
 * only to the SCMS origin, and that origin comes from the worker's configuration
 * (`scmsOrigins` on `withPubSubHandler`, else `SCMS_ALLOWED_ORIGINS`), never from the message:
 *
 * - configured: `jobUrl` must be on an allowed origin (else the message is acked with an error and
 *   nothing is called), and a token goes only to `jobUrl`'s origin; a `statusUrl` (or any URL) on
 *   another origin is refused with a logged error and never called.
 * - not configured: a `bearer` message behaves exactly as before; a `both` or `exchange` message is
 *   acked with an error and nothing is exchanged.
 */
describe('withPubSubHandler SCMS origins', () => {
  const SCMS = 'https://scms.test';
  const ATTACKER = 'https://attacker.test';
  const HANDSHAKE = 'message-handshake-token';
  const NONCE = 'test-exchange-nonce-0123456789abcdef';
  const IDENTITY = 'eyJhbGciOiJSUzI1NiJ9.eyJpZGVudGl0eSI6MX0.sig-identity-token';
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const EXCHANGED = `${b64({ alg: 'EdDSA', typ: 'scms-job+jwt' })}.${b64({
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.sig-exchanged-token`;

  type Call = { url: string; method: string; headers: Headers };
  let calls: Call[];
  let logged: string[];
  let tmpRoot: string;
  const prevRewrite = process.env.TASK_CONVERTER_REWRITE_LOCALHOST;
  const prevOrigins = process.env.SCMS_ALLOWED_ORIGINS;
  const identityTokenSource = vi.fn<(audience: string) => Promise<string>>(async () => IDENTITY);

  function expressRes() {
    const res: any = { headersSent: false };
    res.status = vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    });
    res.send = vi.fn((body: unknown) => {
      res.body = body;
      res.headersSent = true;
      return res;
    });
    return res as ExpressResponse & { statusCode?: number; body?: any };
  }

  function message(attributes: Record<string, string>): Request {
    return {
      body: {
        message: {
          messageId: 'msg-f1',
          attributes: { jobUrl: `${SCMS}/v1/jobs/job-1`, userId: 'user-1', ...attributes },
          data: Buffer.from(JSON.stringify({ taskId: 'task-1' }), 'utf-8').toString('base64'),
        },
      },
    } as unknown as Request;
  }

  /** The QA repro: the handler fails, so onFailure PUTs the failure state to statusUrl. */
  function failingHandler(options: Record<string, unknown> = {}) {
    return withPubSubHandler(
      async () => {
        throw new Error('make the handler fail so onFailure runs');
      },
      {
        tmpFolderRoot: tmpRoot,
        identityTokenSource,
        onFailure: async (client, failureState, userId, res) =>
          client.submissions.putStatus(failureState, userId, res),
        ...options,
      },
    );
  }

  function completingHandler(options: Record<string, unknown> = {}) {
    const seen: HandlerContext[] = [];
    const handle = withPubSubHandler(
      async (ctx) => {
        seen.push(ctx);
        await ctx.client.submissions.putStatus('PUBLISHED', 'user-1', ctx.res);
        await ctx.client.jobs.completed(ctx.res, 'done', {});
      },
      { tmpFolderRoot: tmpRoot, identityTokenSource, ...options },
    );
    return { handle, seen };
  }

  const to = (origin: string) => calls.filter((c) => c.url.startsWith(origin));

  beforeEach(() => {
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = '0';
    delete process.env.SCMS_ALLOWED_ORIGINS;
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'scms-tasks-origins-'));
    calls = [];
    logged = [];
    identityTokenSource.mockClear();
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      });
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        calls.push({
          url,
          method: (init?.method ?? 'GET').toUpperCase(),
          headers: new Headers(init?.headers),
        });
        if (url.endsWith('/token/exchange')) {
          return new Response(JSON.stringify({ access_token: EXCHANGED, expires_in: 3600 }), {
            status: 200,
          });
        }
        return new Response('{}', { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = prevRewrite;
    if (prevOrigins === undefined) delete process.env.SCMS_ALLOWED_ORIGINS;
    else process.env.SCMS_ALLOWED_ORIGINS = prevOrigins;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('exchange mode: a statusUrl on another origin never receives the exchanged token (refused with a logged error, not called)', async () => {
    const res = expressRes();
    await failingHandler({ scmsOrigins: [SCMS] })(
      message({
        tokenExchange: 'v1',
        tokenExchangeNonce: NONCE,
        statusUrl: `${ATTACKER}/attacker/status`,
        failureState: 'FAILED',
      }),
      res,
    );
    expect(to(ATTACKER)).toEqual([]);
    expect(logged.some((line) => /refused/i.test(line) && line.includes(ATTACKER))).toBe(true);
    // The job itself is still told it failed, at its SCMS URL, with the exchanged token
    const patch = to(SCMS).find((c) => c.method === 'PATCH');
    expect(patch?.headers.get('authorization')).toBe(`Bearer ${EXCHANGED}`);
  });

  it('exchange mode with no SCMS origin configured refuses to exchange and acks with an error', async () => {
    const { handle, seen } = completingHandler();
    const res = expressRes();
    await handle(message({ tokenExchange: 'v1', tokenExchangeNonce: NONCE }), res);
    expect(res.statusCode).toBe(200);
    expect(res.body?.errors?.[0]).toMatch(/SCMS_ALLOWED_ORIGINS|scmsOrigins/);
    expect(identityTokenSource).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(seen).toHaveLength(0);
    expect(fs.readdirSync(tmpRoot)).toEqual([]);
  });

  it('both mode with no SCMS origin configured refuses too (no exchange, no fallback, acked)', async () => {
    const { handle, seen } = completingHandler();
    const res = expressRes();
    await handle(
      message({ tokenExchange: 'v1', tokenExchangeNonce: NONCE, handshake: HANDSHAKE }),
      res,
    );
    expect(res.statusCode).toBe(200);
    expect(identityTokenSource).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(seen).toHaveLength(0);
  });

  it('a jobUrl on an origin that is not allowed is acked with an error before any exchange or call', async () => {
    for (const attributes of [
      { tokenExchange: 'v1', tokenExchangeNonce: NONCE },
      { handshake: HANDSHAKE },
    ]) {
      calls = [];
      const { handle, seen } = completingHandler({ scmsOrigins: [SCMS] });
      const res = expressRes();
      await handle(message({ ...attributes, jobUrl: `${ATTACKER}/v1/jobs/job-1` }), res);
      expect(res.statusCode).toBe(200);
      expect(res.body?.errors?.[0]).toMatch(/jobUrl/);
      expect(calls).toEqual([]);
      expect(seen).toHaveLength(0);
    }
    expect(identityTokenSource).not.toHaveBeenCalled();
  });

  it('SCMS_ALLOWED_ORIGINS configures the allow-list when no option is given (comma separated)', async () => {
    process.env.SCMS_ALLOWED_ORIGINS = `https://other.test, ${SCMS}/`;
    const { handle, seen } = completingHandler();
    await handle(message({ tokenExchange: 'v1', tokenExchangeNonce: NONCE }), expressRes());
    expect(identityTokenSource).toHaveBeenCalledWith(`${SCMS}/v1`);
    expect(seen).toHaveLength(1);
    expect(seen[0].attributes.handshake).toBe(EXCHANGED);
  });

  it('bearer mode with an allow-list: a cross-origin statusUrl is refused and same-origin calls carry the token', async () => {
    const { handle } = completingHandler({ scmsOrigins: [SCMS] });
    await handle(message({ handshake: HANDSHAKE, statusUrl: `${ATTACKER}/status` }), expressRes());
    expect(to(ATTACKER)).toEqual([]);
    const scms = to(SCMS);
    expect(scms.length).toBeGreaterThan(0);
    for (const call of scms) expect(call.headers.get('authorization')).toBe(`Bearer ${HANDSHAKE}`);
  });

  it("bearer mode with no allow-list keeps today's behaviour exactly (a same-origin or cross-origin statusUrl gets the message token)", async () => {
    const { handle } = completingHandler();
    await handle(message({ handshake: HANDSHAKE, statusUrl: `${ATTACKER}/status` }), expressRes());
    const put = to(ATTACKER).find((c) => c.method === 'PUT');
    expect(put?.headers.get('authorization')).toBe(`Bearer ${HANDSHAKE}`);
  });

  it('an allow-list entry that is not an http(s) origin throws when the handler is built', () => {
    expect(() => withPubSubHandler(async () => undefined, { scmsOrigins: ['not a url'] })).toThrow(
      /scmsOrigins/,
    );
    process.env.SCMS_ALLOWED_ORIGINS = 'ftp://scms.test';
    expect(() => withPubSubHandler(async () => undefined)).toThrow(/SCMS_ALLOWED_ORIGINS/);
  });
});

describe('SCMSClient tokenOrigins', () => {
  const SCMS = 'https://scms.test';
  const OTHER = 'https://other.test';
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  /** A job token five minutes from expiry, so the next call renews it. */
  const EXPIRING = `${b64({ alg: 'EdDSA', typ: 'scms-job+jwt' })}.${b64({
    exp: Math.floor(Date.now() / 1000) + 300,
  })}.sig`;
  let calls: { url: string; authorization: string | null }[];
  const prevRewrite = process.env.TASK_CONVERTER_REWRITE_LOCALHOST;

  function expressRes(): ExpressResponse {
    const res: any = { headersSent: false };
    res.status = vi.fn(() => res);
    res.send = vi.fn(() => res);
    return res as ExpressResponse;
  }

  beforeEach(() => {
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = '0';
    calls = [];
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation(() => undefined);
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({
          url: typeof input === 'string' ? input : input.toString(),
          authorization: new Headers(init?.headers).get('authorization'),
        });
        return new Response('{}', { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = prevRewrite;
  });

  it('with tokenOrigins, no request (status, works, renewal) carries the token off those origins', async () => {
    const client = new SCMSClient(`${SCMS}/v1/jobs/job-1`, `${OTHER}/status`, EXPIRING, {
      baseUrl: `${OTHER}/v1`,
      tokenOrigins: [SCMS],
    });
    await client.submissions.putStatus('FAILED', 'user-1', expressRes());
    await expect(
      client.works.addFilesToWorkVersion('w', 'v', [
        {
          name: 'a',
          size: 1,
          type: 't',
          path: 'a',
          md5: 'x',
          uploadDate: 'd',
          slot: 's',
        },
      ]),
    ).rejects.toThrow(/refused/i);
    await expect(client.works.mergeContainsIntoWorkAndVersion('w', 'v', ['x'])).rejects.toThrow(
      /refused/i,
    );
    expect(calls.filter((c) => c.url.startsWith(OTHER))).toEqual([]);
  });

  it('with tokenOrigins, the job PATCH on the allowed origin carries the token', async () => {
    const client = new SCMSClient(`${SCMS}/v1/jobs/job-1`, `${SCMS}/v1/jobs/job-1`, 'tok', {
      tokenOrigins: [SCMS],
    });
    await client.jobs.running(expressRes(), 'go');
    expect(calls).toEqual([{ url: `${SCMS}/v1/jobs/job-1`, authorization: 'Bearer tok' }]);
  });
});
