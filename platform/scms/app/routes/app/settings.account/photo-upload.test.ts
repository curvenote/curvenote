// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LINKED_PHOTO_UNAVAILABLE } from '../../../lib/profile-photo';
import { loadLinkedPhoto } from './photo-upload';

function answer(body: string, init: ResponseInit) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, init)),
  );
}

describe('loadLinkedPhoto', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('gets the linked account’s picture as an image file', async () => {
    answer('png-bytes', { status: 200, headers: { 'Content-Type': 'image/png' } });
    const file = await loadLinkedPhoto('acct 1');
    expect(file).toBeInstanceOf(File);
    expect(file.type).toBe('image/png');
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/app/settings/account-photo?account=acct%201');
  });

  test('hands the abort signal to the request and rejects when it aborts', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        init.signal?.throwIfAborted();
        return new Response('png-bytes', { status: 200, headers: { 'Content-Type': 'image/png' } });
      }),
    );
    controller.abort();
    await expect(loadLinkedPhoto('acct-1', controller.signal)).rejects.toThrow();
    expect(vi.mocked(fetch).mock.calls[0][1]?.signal).toBe(controller.signal);
  });

  test('throws our words, never the server’s, when it answers in plain text', async () => {
    answer('Upstream timed out', { status: 502, headers: { 'Content-Type': 'text/plain' } });
    const error = await loadLinkedPhoto('acct-1').catch((e: Error) => e);
    expect((error as Error).message).toBe(LINKED_PHOTO_UNAVAILABLE);
  });

  test('throws our words, never the page, when an OK answer is not an image', async () => {
    answer('<html>Sign in</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    const error = await loadLinkedPhoto('acct-1').catch((e: Error) => e);
    expect((error as Error).message).toBe(LINKED_PHOTO_UNAVAILABLE);
    expect((error as Error).message).not.toContain('<');
  });

  test('throws our words when the request itself fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(loadLinkedPhoto('acct-1')).rejects.toThrow(LINKED_PHOTO_UNAVAILABLE);
  });
});
