// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, test, vi } from 'vitest';
import { fetchPicture, findLinkedPhoto, linkedPhotoAccounts } from './linked-photo.server';

const PICTURE_MAX_BYTES = 4 * 1024 * 1024;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const account = (provider: string, profile: unknown) => ({
  id: provider,
  provider,
  pending: false,
  profile,
});

describe('linkedPhotoAccounts', () => {
  test.each([
    ['http://cdn.bsky.app/a'],
    ['https://evil.com/a.png'],
    ['https://cdn.bsky.app.evil.com/a'],
    ['https://user:pw@cdn.bsky.app/a'],
    ['https://cdn.bsky.app:8443/a'],
    ['not a url'],
    [42],
    [null],
  ])('offers nothing for the stored link %s', (value) => {
    expect(linkedPhotoAccounts([account('bluesky', { avatar: value })])).toEqual([]);
  });

  test('offers nothing for a profile that is not an object', () => {
    expect(linkedPhotoAccounts([account('github', null), account('github', 'x')])).toEqual([]);
  });

  test('tries the 512 px Google picture first, then the stored link', () => {
    const [google] = linkedPhotoAccounts([
      account('google', { photoURL: 'https://lh3.googleusercontent.com/a/abc=s96-c' }),
    ]);
    expect(google.urls.map((u) => u.href)).toEqual([
      'https://lh3.googleusercontent.com/a/abc=s512-c',
      'https://lh3.googleusercontent.com/a/abc=s96-c',
    ]);
    const [bare] = linkedPhotoAccounts([
      account('google', { photoURL: 'https://lh3.googleusercontent.com/a/abc' }),
    ]);
    expect(bare.urls[0].href).toBe('https://lh3.googleusercontent.com/a/abc=s512-c');
    const [sized] = linkedPhotoAccounts([
      account('google', { photoURL: 'https://lh3.googleusercontent.com/a/abc=s512-c' }),
    ]);
    expect(sized.urls.map((u) => u.href)).toEqual([
      'https://lh3.googleusercontent.com/a/abc=s512-c',
    ]);
  });

  test('reads each provider from the key it stores the link under, as stored', () => {
    const result = linkedPhotoAccounts([
      account('github', { avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' }),
      account('bluesky', { avatar: 'https://cdn.bsky.app/img/avatar/plain/did/cid@jpeg' }),
    ]);
    expect(result.map((a) => a.urls.map((u) => u.href))).toEqual([
      ['https://avatars.githubusercontent.com/u/1?v=4'],
      ['https://cdn.bsky.app/img/avatar/plain/did/cid@jpeg'],
    ]);
  });

  test('ignores pending accounts, unknown providers and another provider’s key or host', () => {
    const result = linkedPhotoAccounts([
      {
        ...account('google', { photoURL: 'https://lh3.googleusercontent.com/a/x' }),
        pending: true,
      },
      account('orcid', { photoURL: 'https://lh3.googleusercontent.com/a/x' }),
      account('github', { photoURL: 'https://avatars.githubusercontent.com/u/1' }),
      account('github', { avatar_url: 'https://cdn.bsky.app/a' }),
    ]);
    expect(result).toEqual([]);
  });
});

describe('findLinkedPhoto', () => {
  const accounts = [
    account('google', { photoURL: 'https://lh3.googleusercontent.com/a/abc=s96-c' }),
    {
      id: 'p',
      provider: 'google',
      pending: true,
      profile: { photoURL: 'https://lh3.googleusercontent.com/a/x' },
    },
    { id: 'o', provider: 'orcid', pending: false, profile: { orcid: '0000' } },
  ];

  test('finds an offered account by id', () => {
    expect(findLinkedPhoto(accounts, 'google')?.provider).toBe('google');
  });

  test.each(['other-users-account', 'p', 'o', null])('finds nothing for %s', (id) => {
    expect(findLinkedPhoto(accounts, id)).toBeNull();
  });
});

describe('fetchPicture', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const url = new URL('https://cdn.bsky.app/a');
  const second = new URL('https://cdn.bsky.app/b');

  test('returns the bytes and sniffed type, refusing redirects with a timeout', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(PNG, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchPicture([url]);
    expect(result.ok && result.picture.type).toBe('image/png');
    expect(result.ok && Array.from(result.picture.bytes)).toEqual(Array.from(PNG));
    const init = fetchMock.mock.calls[0][1];
    expect(init.redirect).toBe('error');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  const NOT_AN_IMAGE = 'Picture is not a WebP, PNG or JPEG image';

  test.each([
    [
      'a 404',
      () => new Response('nope', { status: 404 }),
      'Picture request failed with status 404',
    ],
    ['an HTML body', () => new Response('<html></html>', { status: 200 }), NOT_AN_IMAGE],
    [
      'an SVG body',
      () => new Response('<svg xmlns="http://www.w3.org/2000/svg"/>', { status: 200 }),
      NOT_AN_IMAGE,
    ],
    [
      'an oversized body',
      () => new Response(new Uint8Array(PICTURE_MAX_BYTES + 1).fill(1), { status: 200 }),
      'Picture is too large',
    ],
  ])('answers not ok for %s', async (_name, respond, reason) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => respond()),
    );
    expect(await fetchPicture([url])).toEqual({ ok: false, reason });
  });

  test('answers not ok when fetch aborts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('aborted', 'AbortError')));
    expect(await fetchPicture([url])).toEqual({
      ok: false,
      reason: 'Picture request failed: AbortError',
    });
  });

  test('answers not ok when the network fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    expect(await fetchPicture([url])).toEqual({
      ok: false,
      reason: 'Picture request failed: TypeError',
    });
  });

  test('tries the next URL once after the first URL fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('nope', { status: 404 }))
      .mockResolvedValueOnce(new Response(PNG, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchPicture([url, second]);
    expect(result.ok && result.picture.type).toBe('image/png');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(second);
  });

  test('answers not ok after calling fetch exactly twice when both URLs fail', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('nope', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchPicture([url, second])).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('cancels the body of a non-OK response', async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({ pull() {}, cancel });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 500 })));
    expect((await fetchPicture([url])).ok).toBe(false);
    expect(cancel).toHaveBeenCalled();
  });

  test('gives the fallback the same signal as the first attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('nope', { status: 404 }))
      .mockResolvedValueOnce(new Response(PNG, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await fetchPicture([url, second]);
    expect(fetchMock.mock.calls[1][1].signal).toBe(fetchMock.mock.calls[0][1].signal);
  });
});
