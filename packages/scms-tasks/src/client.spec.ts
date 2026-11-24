// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Response as ExpressResponse } from 'express';
import { SCMSClient } from './client';

/**
 * Worker contract for the handshake route guard. The converter, Proofig and PMC workers
 * all call SCMS through this client with their job handshake. The SCMS honours a handshake only
 * on the routes below, so every call this client makes to the SCMS origin must be one of them,
 * and the handshake must never go to the storage host.
 */
describe('SCMSClient worker contract: the handshake goes only to the opted-in routes', () => {
  const SCMS = 'https://scms.test';
  const STORAGE = 'https://storage.example.com';
  const TOKEN = 'tok';
  const ALLOWED: { method: string; path: RegExp; name: string }[] = [
    { method: 'PATCH', path: /^\/v1\/jobs\/[^/]+$/, name: 'PATCH /v1/jobs/:id' },
    {
      method: 'PUT',
      path: /^\/v1\/sites\/[^/]+\/submissions\/[^/]+\/status$/,
      name: 'PUT /v1/sites/:s/submissions/:id/status',
    },
    {
      method: 'PATCH',
      path: /^\/v1\/works\/[^/]+\/versions\/[^/]+\/files$/,
      name: 'PATCH /v1/works/:w/versions/:v/files',
    },
    {
      method: 'PATCH',
      path: /^\/v1\/works\/[^/]+\/versions\/[^/]+\/contains$/,
      name: 'PATCH /v1/works/:w/versions/:v/contains',
    },
    { method: 'POST', path: /^\/v1\/uploads\/stage$/, name: 'POST /v1/uploads/stage' },
    { method: 'POST', path: /^\/v1\/uploads\/commit$/, name: 'POST /v1/uploads/commit' },
  ];

  type Call = { url: URL; method: string; headers: Headers };
  let calls: Call[];
  let tmpDir: string;
  let localPath: string;
  let md5: string;
  const prevRewrite = process.env.TASK_CONVERTER_REWRITE_LOCALHOST;

  function expressRes(): ExpressResponse {
    const res: any = { headersSent: false };
    res.status = vi.fn(() => res);
    res.send = vi.fn(() => res);
    return res as ExpressResponse;
  }

  beforeEach(() => {
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = '0';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scms-tasks-contract-'));
    localPath = path.join(tmpDir, 'paper.pdf');
    fs.writeFileSync(localPath, '%PDF-1.4 test');
    md5 = createHash('md5').update(fs.readFileSync(localPath)).digest('hex');
    calls = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        const method = (init?.method ?? 'GET').toUpperCase();
        calls.push({ url, method, headers: new Headers(init?.headers) });
        if (url.origin === SCMS && url.pathname === '/v1/uploads/stage') {
          return Response.json({
            cached_items: [],
            upload_items: [
              {
                path: 'out/paper.pdf',
                content_type: 'application/pdf',
                md5,
                size: fs.statSync(localPath).size,
                signed_url: `${STORAGE}/bucket/sa-1/${md5}?sig=1`,
                upload: { protocol: 'put', url: `${STORAGE}/bucket/sa-1/${md5}?sig=1` },
              },
            ],
          });
        }
        return new Response('{}', { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = prevRewrite;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('calls only the opted-in SCMS routes, each with Bearer <handshake>; the signed-URL PUT carries no Authorization', async () => {
    const client = new SCMSClient(
      `${SCMS}/v1/jobs/job-1`,
      `${SCMS}/v1/sites/test-site/submissions/sub-1/status`,
      TOKEN,
    );

    await client.jobs.running(expressRes(), 'running');
    await client.jobs.completed(expressRes(), 'done', { ok: true });
    await client.jobs.failed(expressRes(), 'failed');
    await client.submissions.putStatus('PUBLISHED', 'user-1', expressRes());
    await client.works.addFilesToWorkVersion('work-1', 'wv-1', [
      {
        name: 'paper.pdf',
        size: 13,
        type: 'application/pdf',
        path: 'paper.pdf',
        md5,
        uploadDate: '2026-11-13T00:00:00.000Z',
        slot: 'pdf',
      },
    ]);
    await client.works.mergeContainsIntoWorkAndVersion('work-1', 'wv-1', ['figures']);
    await client.uploads.uploadSingleFileToCdn({
      cdn: 'https://cdn.example.com',
      cdnKey: 'key-1',
      localPath,
      storagePath: 'out/paper.pdf',
    });

    const scmsCalls = calls.filter((c) => c.url.origin === SCMS);
    const otherCalls = calls.filter((c) => c.url.origin !== SCMS);

    const unexpected = scmsCalls
      .filter((c) => !ALLOWED.some((a) => a.method === c.method && a.path.test(c.url.pathname)))
      .map((c) => `${c.method} ${c.url.pathname}`);
    expect(unexpected, 'SCMS calls outside the opted-in routes').toEqual([]);

    for (const c of scmsCalls) {
      expect(c.headers.get('authorization'), `${c.method} ${c.url.pathname}`).toBe(
        `Bearer ${TOKEN}`,
      );
    }

    // Every opted-in route was exercised, so each worker call path still reaches the SCMS.
    const reached = ALLOWED.filter((a) =>
      scmsCalls.some((c) => c.method === a.method && a.path.test(c.url.pathname)),
    ).map((a) => a.name);
    expect(reached).toEqual(ALLOWED.map((a) => a.name));

    const signedPut = otherCalls.filter((c) => c.method === 'PUT');
    expect(signedPut).toHaveLength(1);
    for (const c of otherCalls) {
      expect(c.headers.get('authorization'), `${c.method} ${c.url.href}`).toBeNull();
    }
  });
});

/**
 * The GCS resumable path. The signed URL is the credential for the storage
 * host, so the worker's handshake goes to the SCMS (stage, commit) and never to storage: not on
 * the resumable-upload start POST, not on the PUTs to the session URL, not on the completion
 * check.
 */
describe('SCMSClient worker contract: the resumable upload sends the handshake only to the SCMS', () => {
  const SCMS = 'https://scms.test';
  const STORAGE = 'https://storage.example.com';
  const TOKEN = 'tok';

  type Call = { url: URL; method: string; headers: Headers };
  let calls: Call[];
  let tmpDir: string;
  const prevRewrite = process.env.TASK_CONVERTER_REWRITE_LOCALHOST;

  beforeEach(() => {
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = '0';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scms-tasks-resumable-'));
    fs.mkdirSync(path.join(tmpDir, 'site', 'img'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'paper.pdf'), '%PDF-1.4 test');
    fs.writeFileSync(path.join(tmpDir, 'site', 'index.html'), '<html></html>');
    fs.writeFileSync(path.join(tmpDir, 'site', 'img', 'fig.png'), 'png');
    calls = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        const method = (init?.method ?? 'GET').toUpperCase();
        calls.push({ url, method, headers: new Headers(init?.headers) });
        if (url.origin === SCMS && url.pathname === '/v1/uploads/stage') {
          const { files } = JSON.parse(String(init?.body)) as {
            files: { path: string; md5: string; size: number; content_type: string }[];
          };
          return Response.json({
            cached_items: [],
            // The first item names the protocol, the rest leave it to the default (gcs-resumable)
            upload_items: files.map((f, i) => ({
              ...f,
              signed_url: `${STORAGE}/bucket/sa-1/${f.md5}?X-Goog-Signature=sig${i}`,
              ...(i === 0 ? { upload: { protocol: 'gcs-resumable' } } : {}),
            })),
          });
        }
        if (url.origin === STORAGE && method === 'POST') {
          // Resumable session start on the signed URL: the signature is the credential
          if (!url.searchParams.get('X-Goog-Signature')) return new Response('', { status: 403 });
          return new Response('', {
            status: 201,
            headers: { location: `${STORAGE}/upload/session?upload_id=${url.pathname}` },
          });
        }
        return new Response('{}', { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = prevRewrite;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('uploadSingleFileToCdn and uploadFolderToCdn: every request to the storage host carries no Authorization; SCMS calls carry Bearer <handshake>', async () => {
    const client = new SCMSClient(
      `${SCMS}/v1/jobs/job-1`,
      `${SCMS}/v1/sites/test-site/submissions/sub-1/status`,
      TOKEN,
    );

    const single = await client.uploads.uploadSingleFileToCdn({
      cdn: 'https://cdn.example.com',
      cdnKey: 'key-1',
      localPath: path.join(tmpDir, 'paper.pdf'),
      storagePath: 'out/paper.pdf',
    });
    const folder = await client.uploads.uploadFolderToCdn({
      cdn: 'https://cdn.example.com',
      cdnKey: 'key-1',
      localFolder: path.join(tmpDir, 'site'),
    });

    // The signed-URL flow still works without the handshake
    expect(single).toEqual({ path: 'key-1/out/paper.pdf' });
    expect(folder).toEqual({ cdnKey: 'key-1', fileCount: 2 });

    const scmsCalls = calls.filter((c) => c.url.origin === SCMS);
    const storageCalls = calls.filter((c) => c.url.origin !== SCMS);

    expect(scmsCalls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'POST /v1/uploads/stage',
      'POST /v1/uploads/commit',
      'POST /v1/uploads/stage',
      'POST /v1/uploads/commit',
    ]);
    for (const c of scmsCalls) {
      expect(c.headers.get('authorization'), `${c.method} ${c.url.pathname}`).toBe(
        `Bearer ${TOKEN}`,
      );
    }

    // One resumable start per file (paper.pdf, index.html, fig.png), each on its signed URL
    const starts = storageCalls.filter((c) => c.method === 'POST');
    expect(starts).toHaveLength(3);
    for (const c of starts) {
      expect(c.headers.get('x-goog-resumable')).toBe('start');
      expect(c.url.searchParams.get('X-Goog-Signature')).toMatch(/^sig\d$/);
    }
    expect(storageCalls.filter((c) => c.method === 'PUT').length).toBeGreaterThanOrEqual(3);

    for (const c of storageCalls) {
      expect(c.headers.get('authorization'), `${c.method} ${c.url.href}`).toBeNull();
    }
  });
});

/**
 * The same contract with a scoped job token near its expiry. The client renews it once,
 * at the SCMS (`POST /v1/jobs/:id/token`, with the token it holds), and every later SCMS call
 * carries the new token. The storage host still gets no Authorization at all.
 */
describe('SCMSClient worker contract: a job token is renewed only at the SCMS and never reaches storage', () => {
  const SCMS = 'https://scms.test';
  const STORAGE = 'https://storage.example.com';
  const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const HELD = `${b64({ alg: 'EdDSA', typ: 'scms-job+jwt' })}.${b64({ exp: now + 120 })}.held`;
  const RENEWED = `${b64({ alg: 'EdDSA', typ: 'scms-job+jwt' })}.${b64({ exp: now + 3600 })}.new`;

  type Call = { url: URL; method: string; headers: Headers };
  let calls: Call[];
  let tmpDir: string;
  let localPath: string;
  let md5: string;
  const prevRewrite = process.env.TASK_CONVERTER_REWRITE_LOCALHOST;

  beforeEach(() => {
    process.env.TASK_CONVERTER_REWRITE_LOCALHOST = '0';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scms-tasks-renewal-'));
    localPath = path.join(tmpDir, 'paper.pdf');
    fs.writeFileSync(localPath, '%PDF-1.4 test');
    md5 = createHash('md5').update(fs.readFileSync(localPath)).digest('hex');
    calls = [];
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        const method = (init?.method ?? 'GET').toUpperCase();
        calls.push({ url, method, headers: new Headers(init?.headers) });
        if (url.origin === SCMS && url.pathname === '/v1/jobs/job-1/token') {
          return Response.json({ token: RENEWED, expires_at: now + 3600 });
        }
        if (url.origin === SCMS && url.pathname === '/v1/uploads/stage') {
          return Response.json({
            cached_items: [],
            upload_items: [
              {
                path: 'out/paper.pdf',
                content_type: 'application/pdf',
                md5,
                size: fs.statSync(localPath).size,
                signed_url: `${STORAGE}/bucket/jobs/job-1/${md5}?sig=1`,
                upload: { protocol: 'put', url: `${STORAGE}/bucket/jobs/job-1/${md5}?sig=1` },
              },
            ],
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
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('renews once at the SCMS; every later SCMS call carries the new token; storage gets none', async () => {
    const client = new SCMSClient(
      `${SCMS}/v1/jobs/job-1`,
      `${SCMS}/v1/sites/test-site/submissions/sub-1/status`,
      HELD,
    );
    await client.uploads.uploadSingleFileToCdn({
      cdn: 'https://cdn.example.com',
      cdnKey: 'key-1',
      localPath,
      storagePath: 'out/paper.pdf',
    });
    await client.jobs.completed(
      { headersSent: false, status: vi.fn().mockReturnThis(), send: vi.fn() } as any,
      'done',
      { ok: true },
    );

    const scmsCalls = calls.filter((c) => c.url.origin === SCMS);
    expect(scmsCalls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'POST /v1/jobs/job-1/token',
      'POST /v1/uploads/stage',
      'POST /v1/uploads/commit',
      'PATCH /v1/jobs/job-1',
    ]);
    expect(scmsCalls[0].headers.get('authorization')).toBe(`Bearer ${HELD}`);
    for (const c of scmsCalls.slice(1)) {
      expect(c.headers.get('authorization'), `${c.method} ${c.url.pathname}`).toBe(
        `Bearer ${RENEWED}`,
      );
    }
    const storageCalls = calls.filter((c) => c.url.origin !== SCMS);
    expect(storageCalls.length).toBeGreaterThan(0);
    for (const c of storageCalls) expect(c.headers.get('authorization')).toBeNull();
  });
});
