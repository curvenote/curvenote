/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getPrismaClient, upsert } = vi.hoisted(() => ({
  getPrismaClient: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({ getPrismaClient }));

import { action, loader } from './resources.csp-report';

function postReport(
  body: string,
  headers: Record<string, string> = { 'content-type': 'application/csp-report' },
  method = 'POST',
) {
  return {
    request: new Request('http://localhost/app/resources/csp-report', {
      method,
      headers,
      body: method === 'GET' ? undefined : body,
    }),
    params: {},
    context: {},
  } as never;
}

describe('/app/resources/csp-report', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    upsert.mockResolvedValue({ id: 'report-1' });
    getPrismaClient.mockResolvedValue({
      cspViolationReport: { upsert },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('method guards', () => {
    it('loader rejects GET requests with 405', async () => {
      const response = await loader();
      expect(response.status).toBe(405);
      expect(upsert).not.toHaveBeenCalled();
    });

    it.each(['PUT', 'DELETE', 'PATCH'])(
      'action rejects %s requests with 405 without touching Prisma',
      async (method) => {
        const response = await action(postReport('{}', {}, method));
        expect(response.status).toBe(405);
        expect(getPrismaClient).not.toHaveBeenCalled();
        expect(upsert).not.toHaveBeenCalled();
      },
    );
  });

  describe('content-type, size, and payload guards', () => {
    it.each([
      ['missing content-type', {}],
      ['text/plain', { 'content-type': 'text/plain' }],
      ['form-urlencoded', { 'content-type': 'application/x-www-form-urlencoded' }],
    ])('ignores %s with 204 and no DB write', async (_label, headers) => {
      const body = JSON.stringify({ 'csp-report': { 'effective-directive': 'script-src' } });
      const response = await action(postReport(body, headers));
      expect(response.status).toBe(204);
      expect(upsert).not.toHaveBeenCalled();
    });

    it.each([
      'application/csp-report',
      'application/reports+json',
      'application/json',
      'Application/CSP-Report; charset=utf-8',
    ])('accepts %s content-type', async (contentType) => {
      const body = JSON.stringify({ 'csp-report': { 'effective-directive': 'script-src' } });
      const response = await action(postReport(body, { 'content-type': contentType }));
      expect(response.status).toBe(204);
      expect(upsert).toHaveBeenCalledOnce();
    });

    it('drops payloads whose Content-Length header exceeds 32 KiB', async () => {
      const body = JSON.stringify({ 'csp-report': { 'effective-directive': 'script-src' } });
      const response = await action(
        postReport(body, {
          'content-type': 'application/csp-report',
          'content-length': String(32 * 1024 + 1),
        }),
      );
      expect(response.status).toBe(204);
      expect(upsert).not.toHaveBeenCalled();
    });

    it('drops payloads whose actual body exceeds 32K characters without Content-Length', async () => {
      const oversized = JSON.stringify({
        'csp-report': { 'blocked-uri': `https://cdn.example/${'a'.repeat(32 * 1024)}` },
      });
      const response = await action(postReport(oversized));
      expect(response.status).toBe(204);
      expect(upsert).not.toHaveBeenCalled();
    });

    it.each([
      ['empty body', ''],
      ['invalid JSON', '{not json'],
      ['JSON null', 'null'],
      ['unrecognized object', JSON.stringify({ hello: 'world' })],
      ['empty array', JSON.stringify([])],
    ])('returns 204 without writing for %s', async (_label, body) => {
      const response = await action(postReport(body, { 'content-type': 'application/json' }));
      expect(response.status).toBe(204);
      expect(upsert).not.toHaveBeenCalled();
    });
  });

  describe('legacy csp-report payload ingestion', () => {
    it('extracts fields, derives origins and path, and upserts with count increment', async () => {
      const rawReport = {
        'effective-directive': 'script-src-elem',
        'violated-directive': 'script-src',
        'blocked-uri': 'https://cdn.example/scripts/widget.js?v=1',
        'document-uri': 'https://scms.test/app/works/w-1?tab=details',
        disposition: 'enforce',
        'source-file': 'https://scms.test/assets/app.js',
        'line-number': 42,
        'column-number': 17,
      };
      const response = await action(
        postReport(JSON.stringify({ 'csp-report': rawReport }), {
          'content-type': 'application/csp-report',
          'user-agent': 'TestBrowser/1.0',
        }),
      );

      expect(response.status).toBe(204);
      expect(upsert).toHaveBeenCalledOnce();
      const arg = upsert.mock.calls[0][0];
      expect(arg.where.fingerprint).toMatch(/^[a-f0-9]{64}$/);
      expect(arg.create).toMatchObject({
        fingerprint: arg.where.fingerprint,
        effective_directive: 'script-src-elem',
        violated_directive: 'script-src',
        blocked_uri: 'https://cdn.example/scripts/widget.js?v=1',
        blocked_origin: 'https://cdn.example',
        document_origin: 'https://scms.test',
        document_path: '/app/works/w-1',
        disposition: 'enforce',
        source_file: 'https://scms.test/assets/app.js',
        line_number: 42,
        column_number: 17,
        user_agent_sample: 'TestBrowser/1.0',
        latest_payload: rawReport,
        count: 1,
      });
      expect(arg.update).toMatchObject({
        count: { increment: 1 },
        violated_directive: 'script-src',
        blocked_uri: 'https://cdn.example/scripts/widget.js?v=1',
        document_origin: 'https://scms.test',
        source_file: 'https://scms.test/assets/app.js',
        line_number: 42,
        column_number: 17,
        user_agent_sample: 'TestBrowser/1.0',
        latest_payload: rawReport,
      });
      expect(arg.update).not.toHaveProperty('date_first_seen');
      expect(arg.update).not.toHaveProperty('id');
      expect(arg.update).not.toHaveProperty('fingerprint');
      expect(arg.update.date_last_seen).toEqual(expect.any(String));
    });
  });

  describe('Reporting API (reports+json) batch ingestion', () => {
    it('persists only csp-violation entries with object bodies and maps camelCase fields', async () => {
      const batch = [
        null,
        { type: 'deprecation', body: { id: 'old-api' } },
        { type: 'csp-violation', body: null },
        {
          type: 'csp-violation',
          body: {
            effectiveDirective: 'img-src',
            violatedDirective: 'img-src',
            blockedURL: 'https://images.example/a.png',
            documentURL: 'https://scms.test/app/dashboard',
            disposition: 'report',
            sourceFile: 'https://scms.test/app.js',
            lineNumber: 10,
            columnNumber: 3,
          },
        },
        {
          type: 'csp-violation',
          body: {
            effectiveDirective: 'style-src',
            blockedURL: 'inline',
            documentURL: 'https://scms.test/app/settings',
            disposition: 'enforce',
          },
        },
      ];

      const response = await action(
        postReport(JSON.stringify(batch), { 'content-type': 'application/reports+json' }),
      );

      expect(response.status).toBe(204);
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(upsert.mock.calls[0][0].create).toMatchObject({
        effective_directive: 'img-src',
        violated_directive: 'img-src',
        blocked_uri: 'https://images.example/a.png',
        blocked_origin: 'https://images.example',
        document_origin: 'https://scms.test',
        document_path: '/app/dashboard',
        disposition: 'report',
        source_file: 'https://scms.test/app.js',
        line_number: 10,
        column_number: 3,
      });
      expect(upsert.mock.calls[1][0].create).toMatchObject({
        effective_directive: 'style-src',
        blocked_uri: 'inline',
        blocked_origin: 'inline',
        document_path: '/app/settings',
        disposition: 'enforce',
      });
    });
  });

  describe('fingerprint deduplication', () => {
    it('produces the same fingerprint across legacy and Reporting API formats when key fields match', async () => {
      const legacy = {
        'csp-report': {
          'effective-directive': 'connect-src',
          'blocked-uri': 'https://api.example/v1/one?token=aaa',
          'document-uri': 'https://scms.test/app/works/w-1?foo=1',
          disposition: 'enforce',
          'source-file': 'https://scms.test/a.js',
          'line-number': 1,
        },
      };
      const modern = [
        {
          type: 'csp-violation',
          body: {
            effectiveDirective: 'connect-src',
            blockedURL: 'https://api.example/v2/two?token=bbb',
            documentURL: 'https://scms.test/app/works/w-1?bar=2',
            disposition: 'enforce',
            sourceFile: 'https://scms.test/b.js',
            lineNumber: 99,
          },
        },
      ];

      await action(
        postReport(JSON.stringify(legacy), { 'content-type': 'application/csp-report' }),
      );
      await action(
        postReport(JSON.stringify(modern), { 'content-type': 'application/reports+json' }),
      );

      expect(upsert).toHaveBeenCalledTimes(2);
      expect(upsert.mock.calls[0][0].where.fingerprint).toBe(
        upsert.mock.calls[1][0].where.fingerprint,
      );
    });

    it('produces different fingerprints when directive, blocked origin, path, or disposition differs', async () => {
      const base = {
        'effective-directive': 'script-src',
        'blocked-uri': 'https://cdn.example/a.js',
        'document-uri': 'https://scms.test/app/works',
        disposition: 'enforce',
      };
      const variants = [
        base,
        { ...base, 'effective-directive': 'style-src' },
        { ...base, 'blocked-uri': 'https://other.example/a.js' },
        { ...base, 'document-uri': 'https://scms.test/app/sites' },
        { ...base, disposition: 'report' },
      ];

      for (const variant of variants) {
        await action(postReport(JSON.stringify({ 'csp-report': variant })));
      }

      const fingerprints = upsert.mock.calls.map((call) => call[0].where.fingerprint);
      expect(new Set(fingerprints).size).toBe(variants.length);
    });
  });

  describe('field sanitization and error resilience', () => {
    it('truncates floats, drops non-numeric line/column values, and bounds long strings', async () => {
      const longUa = 'U'.repeat(700);
      const longDisposition = 'enforce-'.repeat(10);
      await action(
        postReport(
          JSON.stringify({
            'csp-report': {
              'effective-directive': 'script-src',
              'blocked-uri': 'eval',
              'document-uri': 'not-a-valid-url',
              disposition: longDisposition,
              'line-number': 12.9,
              'column-number': 'not-a-number',
            },
          }),
          {
            'content-type': 'application/csp-report',
            'user-agent': longUa,
          },
        ),
      );

      const created = upsert.mock.calls[0][0].create;
      expect(created.blocked_origin).toBe('eval');
      expect(created.document_origin).toBe('not-a-valid-url');
      expect(created.document_path).toBeUndefined();
      expect(created.line_number).toBe(12);
      expect(created.column_number).toBeUndefined();
      expect(created.disposition).toHaveLength(32);
      expect(created.user_agent_sample).toHaveLength(512);
    });

    it('logs a warning and still returns 204 when persisting one report fails', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      upsert
        .mockRejectedValueOnce(new Error('db connection reset'))
        .mockResolvedValueOnce({ id: 'report-2' });

      const batch = [
        { type: 'csp-violation', body: { effectiveDirective: 'script-src' } },
        { type: 'csp-violation', body: { effectiveDirective: 'img-src' } },
      ];
      const response = await action(
        postReport(JSON.stringify(batch), { 'content-type': 'application/reports+json' }),
      );

      expect(response.status).toBe(204);
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenCalledOnce();
      expect(warnSpy.mock.calls[0][0]).toBe('csp_violation_report_persist_failed');
    });
  });
});
