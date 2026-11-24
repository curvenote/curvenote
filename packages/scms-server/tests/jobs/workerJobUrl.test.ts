import { describe, expect, it, vi } from 'vitest';
import { hooksNotifyBaseUrl, workerJobUrl } from '../../src/backend/jobs/workerJobUrl.server.js';
import type { Context } from '../../src/backend/context.server.js';
import { routeCtx } from '../../src/testing/index.js';

function makeCtx(options?: { tasksCallbackUrl?: string; apiUrl?: string }): Context {
  const ctx = routeCtx({
    request: new Request('http://localhost/internal/jobs/run', { method: 'POST' }),
    config: {
      api: {
        tasksCallbackUrl: options?.tasksCallbackUrl,
        url: options?.apiUrl ?? 'https://scms.example.com/v1',
      },
    },
  });
  return { ...ctx, asApiUrl: vi.fn(ctx.asApiUrl) } as unknown as Context;
}

describe('workerJobUrl', () => {
  it('uses api.url when tasksCallbackUrl is unset', () => {
    const ctx = makeCtx({ apiUrl: 'https://scms.example.com/v1' });
    expect(workerJobUrl(ctx, '/jobs/abc')).toBe('https://scms.example.com/v1/jobs/abc');
    expect(ctx.asApiUrl).not.toHaveBeenCalled();
  });

  it('uses api.url from synthetic queue context instead of localhost request origin', () => {
    const ctx = makeCtx({ apiUrl: 'https://staging.scms.example.com/v1' });
    expect(workerJobUrl(ctx, '/jobs/abc')).toBe('https://staging.scms.example.com/v1/jobs/abc');
  });

  it('uses tasksCallbackUrl when configured', () => {
    const ctx = makeCtx({ tasksCallbackUrl: 'http://host.docker.internal:3031/v1' });
    expect(workerJobUrl(ctx, '/jobs/abc')).toBe('http://host.docker.internal:3031/v1/jobs/abc');
    expect(ctx.asApiUrl).not.toHaveBeenCalled();
  });

  it('normalizes trailing slash on tasksCallbackUrl', () => {
    const ctx = makeCtx({ tasksCallbackUrl: 'http://host.docker.internal:3031/v1/' });
    expect(workerJobUrl(ctx, '/jobs/abc')).toBe('http://host.docker.internal:3031/v1/jobs/abc');
  });
});

describe('hooksNotifyBaseUrl', () => {
  it('returns configured notifyBaseUrl without trailing slash', () => {
    expect(
      hooksNotifyBaseUrl(
        'text-integrity/notify',
        'https://example.com/v1/hooks/text-integrity/notify/',
      ),
    ).toBe('https://example.com/v1/hooks/text-integrity/notify');
  });

  it('throws when notifyBaseUrl is missing or blank', async () => {
    for (const value of [undefined, '   '] as const) {
      try {
        hooksNotifyBaseUrl('text-integrity/notify', value);
        expect.unreachable('expected hooksNotifyBaseUrl to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(Response);
        const res = err as Response;
        expect(res.status).toBe(503);
        const body = (await res.json()) as { message?: string };
        expect(body.message).toContain(
          'Extension notifyBaseUrl is required for hook text-integrity/notify',
        );
      }
    }
  });
});
