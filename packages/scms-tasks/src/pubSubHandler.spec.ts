// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request, Response as ExpressResponse } from 'express';
import { withPubSubHandler, type HandlerContext } from './pubSubHandler';

/**
 * The Pub/Sub wrapper the converter, Proofig and PMC workers share logs
 * enough to debug (job id, message id, attribute names, sizes) but never the job handshake, a
 * bearer value, or the query string of a signed URL in the message data. What it sends to the
 * SCMS is unchanged.
 */
describe('withPubSubHandler logging', () => {
  const SCMS = 'https://scms.test';
  const HANDSHAKE = 'secret-token-123';
  const SECRETS = [HANDSHAKE, 'prooftok', 'sigabc', 'Bearer'];

  type Call = { url: string; method: string; headers: Headers; body: unknown };
  let calls: Call[];
  let logged: unknown[][];
  let tmpRoot: string;
  const prevRewrite = process.env.TASK_CONVERTER_REWRITE_LOCALHOST;

  function expressRes(): ExpressResponse {
    const res: any = { headersSent: false };
    res.status = vi.fn(() => res);
    res.send = vi.fn(() => {
      res.headersSent = true;
      return res;
    });
    return res as ExpressResponse;
  }

  function pubSubRequest(): Request {
    const data = {
      reportUrl: 'https://proofig.test/report/1?token=prooftok',
      files: [
        {
          name: 'paper.pdf',
          signedUrl: 'https://storage.test/b/paper.pdf?X-Goog-Signature=sigabc',
        },
      ],
      taskId: 'task-1',
    };
    return {
      body: {
        subscription: 'projects/p/subscriptions/scmsTaskConverterSub',
        message: {
          messageId: 'msg-1',
          attributes: {
            jobUrl: `${SCMS}/v1/jobs/job-1`,
            statusUrl: `${SCMS}/v1/sites/test-site/submissions/sub-1/status`,
            handshake: HANDSHAKE,
            userId: 'user-1',
            successState: 'PUBLISHED',
            failureState: 'FAILED',
          },
          data: Buffer.from(JSON.stringify(data), 'utf-8').toString('base64'),
        },
      },
    } as unknown as Request;
  }

  function serialize(args: unknown[]): string {
    return args
      .map((a) => {
        if (typeof a === 'string') return a;
        if (a instanceof Error) return `${a.name}: ${a.message} ${a.stack ?? ''}`;
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      })
      .join(' ');
  }

  beforeEach(() => {
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = '0';
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'scms-tasks-pubsub-'));
    calls = [];
    logged = [];
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args);
      });
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({
          url: typeof input === 'string' ? input : input.toString(),
          method: (init?.method ?? 'GET').toUpperCase(),
          headers: new Headers(init?.headers),
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        return new Response('{}', { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = prevRewrite;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('worker logs never contain the handshake', async () => {
    const handle = withPubSubHandler(
      async ({ client, res }) => {
        await client.submissions.putStatus('PUBLISHED', 'user-1', res);
        await client.jobs.completed(res, 'done', {
          exportPath: 'out/paper.pdf',
          reportUrl: 'https://proofig.test/report/1?token=prooftok',
        });
      },
      { tmpFolderRoot: tmpRoot },
    );

    await handle(pubSubRequest(), expressRes());

    expect(logged.length).toBeGreaterThan(0);
    for (const args of logged) {
      const line = serialize(args);
      for (const secret of SECRETS) expect(line, line).not.toContain(secret);
    }
    // Still enough to debug: the job id and the Pub/Sub message id are logged
    const all = logged.map(serialize).join('\n');
    expect(all).toContain('job-1');
    expect(all).toContain('msg-1');
  });

  it('a failing handler logs its error without the signed URL query or the handshake', async () => {
    const handle = withPubSubHandler(
      async () => {
        throw new Error(
          `Failed to download https://storage.test/b/paper.pdf?X-Goog-Signature=sigabc (${HANDSHAKE.length})`,
        );
      },
      { tmpFolderRoot: tmpRoot },
    );

    await handle(pubSubRequest(), expressRes());

    for (const args of logged) {
      const line = serialize(args);
      for (const secret of SECRETS) expect(line, line).not.toContain(secret);
    }
    // The job is still reported FAILED to the SCMS with the handshake
    const failed = calls.find(
      (c) => c.method === 'PATCH' && (c.body as Record<string, unknown>)?.status === 'FAILED',
    );
    expect(failed?.headers.get('authorization')).toBe(`Bearer ${HANDSHAKE}`);
  });

  it('0.5-1: the FAILED job message and results.error sent to the SCMS are redacted', async () => {
    const signedUrl =
      'https://storage.test/b/paper.pdf?X-Goog-Signature=sigabc&X-Goog-Credential=credabc';
    const handle = withPubSubHandler(
      async () => {
        // What undici throws for a URL it cannot parse: the whole URL, query included.
        throw new TypeError(`Failed to parse URL from ${signedUrl} Bearer ${HANDSHAKE}`);
      },
      { tmpFolderRoot: tmpRoot },
    );

    await handle(pubSubRequest(), expressRes());

    const failed = calls.find(
      (c) => c.method === 'PATCH' && (c.body as Record<string, unknown>)?.status === 'FAILED',
    );
    expect(failed).toBeDefined();
    const body = failed?.body as { message: string; results: { error: string; taskId?: string } };
    const sent = JSON.stringify(body);
    for (const secret of ['sigabc', 'credabc', HANDSHAKE]) expect(sent).not.toContain(secret);
    // Still says what failed and where
    expect(body.message).toContain('Failed to parse URL from https://storage.test/b/paper.pdf');
    expect(body.results.error).toContain(
      'Failed to parse URL from https://storage.test/b/paper.pdf',
    );
    expect(failed?.headers.get('authorization')).toBe(`Bearer ${HANDSHAKE}`);
  });

  it('converter still works: handler receives the handshake and the client sends it', async () => {
    let seen: HandlerContext | undefined;
    const handle = withPubSubHandler(
      async (ctx) => {
        seen = ctx;
      },
      { tmpFolderRoot: tmpRoot },
    );

    await handle(pubSubRequest(), expressRes());

    expect(seen?.attributes.handshake).toBe(HANDSHAKE);
    expect(seen?.payload).toMatchObject({ taskId: 'task-1' });
    const running = calls.find((c) => c.method === 'PATCH' && c.url === `${SCMS}/v1/jobs/job-1`);
    expect(running?.headers.get('authorization')).toBe(`Bearer ${HANDSHAKE}`);
    expect(running?.body).toEqual({ status: 'RUNNING', message: 'Starting converter job...' });
  });
});

/**
 * A message dispatched for exchange (`tokenExchange: 'v1'`) carries no bearer, or (mode
 * `both`) a bearer as a fallback. The wrapper gets an identity token from the injected source
 * (default the Cloud Run metadata server) for the SCMS v1 base derived from `jobUrl`, exchanges it
 * at `${jobUrl}/token/exchange`, and builds the client with the exchanged job token, which it also
 * writes to `attributes.handshake` for handlers that read it. In `exchange` mode a refusal acks
 * (the job stays RUNNING for the reaper) and a transient failure nacks (Pub/Sub redelivers); in
 * `both` it falls back to the message token. No log line holds either token.
 */
describe('withPubSubHandler token exchange', () => {
  const SCMS = 'https://scms.test';
  const HANDSHAKE = 'message-handshake-token';
  const IDENTITY = 'eyJhbGciOiJSUzI1NiJ9.eyJpZGVudGl0eSI6MX0.sig-identity-token';
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const EXCHANGED = `${b64({ alg: 'EdDSA', typ: 'scms-job+jwt' })}.${b64({
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.sig-exchanged-token`;

  type Call = { url: string; method: string; headers: Headers; body: unknown };
  let calls: Call[];
  let logged: unknown[][];
  let tmpRoot: string;
  let exchangeAnswer: { status: number; body?: unknown };
  const prevRewrite = process.env.TASK_CONVERTER_REWRITE_LOCALHOST;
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

  /** The dispatch's nonce, added to a tokenExchange message unless it names its own. */
  const NONCE = 'dispatch-nonce-0123456789abcdef-nonce';

  function message(attributes: Record<string, string>): Request {
    const nonce =
      attributes.tokenExchange && !('tokenExchangeNonce' in attributes)
        ? { tokenExchangeNonce: NONCE }
        : {};
    return {
      body: {
        subscription: 'projects/p/subscriptions/scmsTaskConverterSub',
        message: {
          messageId: 'msg-x',
          attributes: {
            jobUrl: `${SCMS}/v1/jobs/job-1`,
            userId: 'user-1',
            ...nonce,
            ...attributes,
          },
          data: Buffer.from(JSON.stringify({ taskId: 'task-1' }), 'utf-8').toString('base64'),
        },
      },
    } as unknown as Request;
  }

  const patches = () => calls.filter((c) => c.method === 'PATCH');
  const exchanges = () => calls.filter((c) => c.url.endsWith('/token/exchange'));
  const lines = () =>
    logged.map((args) =>
      args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '),
    );

  beforeEach(() => {
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = '0';
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'scms-tasks-exchange-'));
    calls = [];
    logged = [];
    exchangeAnswer = { status: 200, body: { access_token: EXCHANGED, expires_in: 3600 } };
    identityTokenSource.mockClear();
    identityTokenSource.mockImplementation(async () => IDENTITY);
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args);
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
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        if (url.endsWith('/token/exchange')) {
          return new Response(JSON.stringify(exchangeAnswer.body ?? {}), {
            status: exchangeAnswer.status,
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
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  function handlerSpy() {
    const seen: HandlerContext[] = [];
    const handle = withPubSubHandler(
      async (ctx) => {
        seen.push(ctx);
        await ctx.client.jobs.completed(ctx.res, 'done', {});
      },
      // An exchange needs the worker's SCMS origins configured
      { tmpFolderRoot: tmpRoot, identityTokenSource, scmsOrigins: [SCMS] },
    );
    return { handle, seen };
  }

  it('exchange mode: the client sends the exchanged token on every call', async () => {
    const { handle } = handlerSpy();
    await handle(message({ tokenExchange: 'v1' }), expressRes());
    expect(identityTokenSource).toHaveBeenCalledWith(`${SCMS}/v1`);
    expect(exchanges()).toHaveLength(1);
    expect(exchanges()[0].url).toBe(`${SCMS}/v1/jobs/job-1/token/exchange`);
    expect(exchanges()[0].headers.get('authorization')).toBe(`Bearer ${IDENTITY}`);
    expect(patches().length).toBe(2);
    for (const call of patches()) {
      expect(call.headers.get('authorization')).toBe(`Bearer ${EXCHANGED}`);
    }
  });

  it('the exchange sends the message nonce in its body', async () => {
    const { handle } = handlerSpy();
    await handle(message({ tokenExchange: 'v1' }), expressRes());
    expect(exchanges()[0].body).toEqual({ nonce: NONCE });
  });

  it('exchange mode with no nonce in the message acks with an error and exchanges nothing', async () => {
    const { handle, seen } = handlerSpy();
    const res = expressRes();
    await handle(message({ tokenExchange: 'v1', tokenExchangeNonce: '' }), res);
    expect(res.statusCode).toBe(200);
    expect(res.body?.errors?.[0]).toMatch(/tokenExchangeNonce/);
    expect(identityTokenSource).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
    expect(seen).toHaveLength(0);
  });

  it('both mode with no nonce uses the message token, with one warning', async () => {
    const { handle, seen } = handlerSpy();
    await handle(
      message({ tokenExchange: 'v1', tokenExchangeNonce: '', handshake: HANDSHAKE }),
      expressRes(),
    );
    expect(exchanges()).toHaveLength(0);
    expect(seen[0].attributes.handshake).toBe(HANDSHAKE);
    expect(
      lines().filter((line) => line.includes('token exchange failed, using the message token')),
    ).toHaveLength(1);
  });

  it('no log line carries the nonce', async () => {
    const { handle } = handlerSpy();
    await handle(message({ tokenExchange: 'v1' }), expressRes());
    exchangeAnswer = { status: 401, body: {} };
    await handle(message({ tokenExchange: 'v1', handshake: HANDSHAKE }), expressRes());
    for (const line of lines()) expect(line, line).not.toContain(NONCE);
  });

  it('exchange mode: attributes.handshake given to the handler is the exchanged token', async () => {
    const { handle, seen } = handlerSpy();
    await handle(message({ tokenExchange: 'v1' }), expressRes());
    expect(seen).toHaveLength(1);
    expect(seen[0].attributes.handshake).toBe(EXCHANGED);
    expect(seen[0].client.handshake).toBe(EXCHANGED);
  });

  it('both mode: exchange wins; on refusal the message token is used and one warning is logged', async () => {
    const won = handlerSpy();
    await won.handle(message({ tokenExchange: 'v1', handshake: HANDSHAKE }), expressRes());
    expect(won.seen[0].attributes.handshake).toBe(EXCHANGED);

    calls = [];
    logged = [];
    exchangeAnswer = { status: 401, body: { status: 401, message: 'Not Authorized.' } };
    const fallback = handlerSpy();
    await fallback.handle(message({ tokenExchange: 'v1', handshake: HANDSHAKE }), expressRes());
    expect(fallback.seen[0].attributes.handshake).toBe(HANDSHAKE);
    for (const call of patches()) {
      expect(call.headers.get('authorization')).toBe(`Bearer ${HANDSHAKE}`);
    }
    const warnings = lines().filter((line) =>
      line.includes('[scms-tasks] token exchange failed, using the message token'),
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('job-1');
    expect(warnings[0]).toContain('401');
  });

  it('both mode: a transient failure also falls back to the message token', async () => {
    identityTokenSource.mockRejectedValue(new Error('metadata server unreachable'));
    const { handle, seen } = handlerSpy();
    await handle(message({ tokenExchange: 'v1', handshake: HANDSHAKE }), expressRes());
    expect(seen[0].attributes.handshake).toBe(HANDSHAKE);
  });

  it('exchange mode: a refused exchange acks (200) and sends no PATCH', async () => {
    exchangeAnswer = { status: 401, body: { status: 401, message: 'Not Authorized.' } };
    const { handle, seen } = handlerSpy();
    const res = expressRes();
    await handle(message({ tokenExchange: 'v1' }), res);
    expect(res.statusCode).toBe(200);
    expect(patches()).toHaveLength(0);
    expect(seen).toHaveLength(0);
    expect(fs.readdirSync(tmpRoot)).toEqual([]);
  });

  it('exchange mode: a malformed jobUrl is acked (200), never redelivered', async () => {
    for (const jobUrl of [
      `${SCMS}/v1/not-jobs/job-1`,
      `${SCMS}/v1/jobs/job-1?x=1`,
      `${SCMS}/v1/jobs/job-1#frag`,
      `${SCMS}/v1/jobs/`,
    ]) {
      calls = [];
      const { handle, seen } = handlerSpy();
      const res = expressRes();
      await handle(message({ tokenExchange: 'v1', jobUrl }), res);
      expect(res.statusCode, jobUrl).toBe(200);
      expect(exchanges(), jobUrl).toHaveLength(0);
      expect(seen).toHaveLength(0);
    }
  });

  it('exchange mode: a metadata failure nacks (400)', async () => {
    identityTokenSource.mockRejectedValue(new Error('metadata server unreachable'));
    const { handle, seen } = handlerSpy();
    const res = expressRes();
    await handle(message({ tokenExchange: 'v1' }), res);
    expect(res.statusCode).toBe(400);
    expect(patches()).toHaveLength(0);
    expect(seen).toHaveLength(0);
  });

  it('exchange mode: a 503 or 429 from the SCMS nacks (400)', async () => {
    for (const status of [503, 429]) {
      calls = [];
      exchangeAnswer = { status, body: { status, message: 'later' } };
      const { handle } = handlerSpy();
      const res = expressRes();
      await handle(message({ tokenExchange: 'v1' }), res);
      expect(res.statusCode, String(status)).toBe(400);
      expect(patches()).toHaveLength(0);
    }
  });

  it('neither attribute → error, no temp folder left', async () => {
    const { handle, seen } = handlerSpy();
    const res = expressRes();
    await handle(message({}), res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ errors: ['handshake or tokenExchange is required'] });
    expect(seen).toHaveLength(0);
    expect(calls).toHaveLength(0);
    expect(fs.readdirSync(tmpRoot)).toEqual([]);
  });

  it('a tokenExchange other than v1 is treated as absent', async () => {
    const withHandshake = handlerSpy();
    await withHandshake.handle(
      message({ tokenExchange: 'v2', handshake: HANDSHAKE }),
      expressRes(),
    );
    expect(exchanges()).toHaveLength(0);
    expect(withHandshake.seen[0].attributes.handshake).toBe(HANDSHAKE);

    const res = expressRes();
    await handlerSpy().handle(message({ tokenExchange: 'yes' }), res);
    expect(res.body).toEqual({ errors: ['handshake or tokenExchange is required'] });
  });

  it('the exchange URL and audience come from jobUrl; no other attribute redirects them', async () => {
    const { handle } = handlerSpy();
    await handle(
      message({
        tokenExchange: 'v1',
        exchangeUrl: 'https://evil.test/steal',
        audience: 'https://evil.test',
        statusUrl: `${SCMS}/v1/sites/test-site/submissions/sub-1/status`,
      }),
      expressRes(),
    );
    expect(identityTokenSource).toHaveBeenCalledWith(`${SCMS}/v1`);
    expect(calls.every((c) => c.url.startsWith(SCMS))).toBe(true);
  });

  it('no log line contains the identity token or the exchanged token', async () => {
    const { handle } = handlerSpy();
    await handle(message({ tokenExchange: 'v1' }), expressRes());
    exchangeAnswer = { status: 403, body: { status: 403 } };
    await handle(message({ tokenExchange: 'v1', handshake: HANDSHAKE }), expressRes());
    await handle(message({ tokenExchange: 'v1' }), expressRes());
    expect(logged.length).toBeGreaterThan(0);
    for (const line of lines()) {
      for (const secret of ['sig-identity-token', 'sig-exchanged-token', HANDSHAKE]) {
        expect(line, line).not.toContain(secret);
      }
    }
  });
});
