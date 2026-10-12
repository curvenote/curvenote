// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect, vi } from 'vitest';
import { publicSiteCors } from './cors';

const PUBLIC = { private: false };
const PRIVATE = { private: true };

function request(method: string) {
  return new Request('http://localhost/v1/sites/science', { method });
}

describe('publicSiteCors', () => {
  it('lets any origin read a public site, without credentials', async () => {
    const res = await publicSiteCors(PUBLIC, request('GET'), async () => Response.json({}));
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, HEAD, OPTIONS');
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    expect(res.headers.get('Access-Control-Allow-Headers')).toBeNull();
  });

  it('keeps the headers the read set', async () => {
    const res = await publicSiteCors(PUBLIC, request('GET'), async () =>
      Response.json({}, { headers: { 'Cache-Control': 'public, max-age=60' } }),
    );
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
  });

  it('answers the preflight without reading', async () => {
    const read = vi.fn(async () => Response.json({}));
    const res = await publicSiteCors(PUBLIC, request('OPTIONS'), read);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(read).not.toHaveBeenCalled();
  });

  it('adds the headers to a thrown response', async () => {
    const thrown = await publicSiteCors(PUBLIC, request('GET'), async () => {
      throw new Response('Not found', { status: 404 });
    }).catch((error) => error);
    expect(thrown).toBeInstanceOf(Response);
    expect(thrown.status).toBe(404);
    expect(thrown.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('rethrows other errors as they are', async () => {
    const error = new Error('boom');
    await expect(
      publicSiteCors(PUBLIC, request('GET'), async () => {
        throw error;
      }),
    ).rejects.toBe(error);
  });

  it('adds nothing for a private site', async () => {
    const res = await publicSiteCors(PRIVATE, request('GET'), async () => Response.json({}));
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const preflight = await publicSiteCors(PRIVATE, request('OPTIONS'), async () =>
      Response.json({}),
    );
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const thrown = await publicSiteCors(PRIVATE, request('GET'), async () => {
      throw new Response('Not found', { status: 404 });
    }).catch((e) => e);
    expect(thrown.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
