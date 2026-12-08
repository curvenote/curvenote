// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect } from 'vitest';
import http from 'node:http';

/**
 * Raw-path requests carrying `.`/`..` segments — raw or percent-encoded, on
 * either `/` or `\` separators (WHATWG treats `\` as a separator for
 * http/https URLs) — are rejected with 400 before routing. `fetch`/URL
 * parsing normalize these paths away (`/v1/doi/%2e%2e/%2e%2e` collapses to
 * `/`), so the requests must be sent on a raw socket: without the guard the
 * escaped request lands on a document route and costs a full app-shell SSR
 * render.
 */

const PORT = 3032;

function rawGet(path: string) {
  return new Promise<{ status: number; contentType: string }>((resolve, reject) => {
    const req = http.request({ host: 'localhost', port: PORT, path, method: 'GET' }, (res) => {
      res.resume();
      res.on('end', () =>
        resolve({
          status: res.statusCode ?? 0,
          contentType: String(res.headers['content-type'] ?? ''),
        }),
      );
    });
    req.on('error', reject);
    req.end();
  });
}

describe('dot-segment paths', () => {
  test.each([
    '/v1/doi/%2e%2e/%2e%2e',
    '/v1/doi/%2E%2E/%2E%2E',
    '/v1/doi/%2e./x',
    '/v1/a/../checks',
    '/v1/a/./checks',
    '/v1/../app',
    '/v1\\..\\..',
    '/v1/doi\\%2e%2e\\%2e%2e',
  ])('GET %s -> 400', async (path) => {
    const res = await rawGet(path);
    expect(res.status).toBe(400);
    expect(res.contentType).not.toContain('text/html');
  });

  test('GET /v1/config -> not rejected', async () => {
    const res = await rawGet('/v1/config');
    expect(res.status).not.toBe(400);
  });
});
