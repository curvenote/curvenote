// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import { httpError, error404, pathHasDotSegments } from './http.js';

describe('httpError', () => {
  it('carries the status and the full message in the JSON body', async () => {
    const response = httpError(422, 'Missing staged uploads', { missing: ['f0'] });
    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body.message).toBe('Missing staged uploads');
    expect(body.missing).toEqual(['f0']);
    expect(response.statusText).toBe('Missing staged uploads');
  });

  it('bounds the reason phrase: the status line is not sized by caller input', async () => {
    const message = `Missing staged uploads: ${'x'.repeat(60_000)}`;
    const response = httpError(422, message);
    expect(response.status).toBe(422);
    expect(response.statusText.length).toBeLessThanOrEqual(256);
    const body = await response.json();
    // the full message still reaches the caller in the body
    expect(body.message).toBe(message);
  });

  it('replaces non-ASCII characters the status line cannot hold', () => {
    const response = httpError(400, 'bad — request');
    expect(response.statusText).toBe('bad ? request');
  });

  it('returns a JSON content-type and nosniff', async () => {
    const response = httpError(500, 'boom');
    expect(response.headers.get('Content-Type')).toBe('application/json');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await response.json()).toMatchObject({ status: 500, message: 'boom' });
  });

  it('merges caller headers instead of dropping them', () => {
    const response = httpError(429, 'slow down', undefined, {
      headers: { 'Retry-After': '30' },
    });
    expect(response.headers.get('Retry-After')).toBe('30');
    expect(response.headers.get('Content-Type')).toBe('application/json');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('keeps caller-provided content headers', () => {
    const response = httpError(400, 'bad', undefined, {
      headers: { 'Content-Type': 'application/problem+json' },
    });
    expect(response.headers.get('Content-Type')).toBe('application/problem+json');
  });
});

describe('error404', () => {
  it('does not reflect the request URL', async () => {
    const response = error404();
    expect(await response.json()).toEqual({ status: 404, message: 'Not found.' });
  });
});

describe('pathHasDotSegments', () => {
  it.each([
    'http://localhost/v1/doi/%2e%2e/%2e%2e',
    'http://localhost/v1/doi/%2E%2E/%2E%2E',
    'http://localhost/v1/doi/%2e./x',
    'http://localhost/v1/a/../checks',
    'http://localhost/v1/a/./checks',
    'http://localhost/../app',
    '/v1/doi/%2e%2e/%2e%2e',
    '/v1/doi/%2e%2e/%2e%2e?x=1',
    '/v1\\..\\..',
    '/v1/doi\\%2e%2e\\%2e%2e',
    '/v1/a\\../checks',
    'http://localhost\\v1\\..\\..',
  ])('detects dot segments in %s', (url) => {
    expect(pathHasDotSegments(url)).toBe(true);
  });

  it.each([
    'http://localhost/v1/doi/10.1101/000000',
    'http://localhost/v1/checks',
    'http://localhost/v1/doi/.../x',
    'http://localhost/v1/doi/..%2e/x',
    'http://localhost/v1/doi/%2e../x',
    'http://localhost/v1/doi/foo.bar/x',
    'http://localhost/',
    'http://localhost',
    '/v1/doi/10.1101/000000',
    'http://localhost/v1/doi/10.1101%2f000000',
    'http://localhost/v1\\doi\\10.1101\\000000',
    '/v1/doi\\10.1101\\000000',
  ])('accepts %s', (url) => {
    expect(pathHasDotSegments(url)).toBe(false);
  });
});
