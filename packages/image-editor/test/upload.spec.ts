import { describe, expect, test } from 'bun:test';
import { uploadTo } from '../src/upload.js';

const info = {
  width: 256,
  height: 256,
  type: 'image/webp',
  kind: 'photo',
  framing: { zoom: 1, x: 0, y: 0, background: null },
};

/** A fetch that records what it was sent and answers with `body`. */
function fakeFetch(body: string, status = 200) {
  const sent: { url: string; init: RequestInit }[] = [];
  const doFetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return new Response(body, { status });
  }) as unknown as typeof fetch;
  return { sent, doFetch };
}

describe('uploadTo', () => {
  test('posts the image as a form field, and reads the url from JSON', async () => {
    const { sent, doFetch } = fakeFetch(JSON.stringify({ url: 'https://cdn.example/a.webp' }));
    const upload = uploadTo('/api/avatars', {
      fetch: doFetch,
      headers: { authorization: 'Bearer t' },
    });
    const url = await upload(new Blob(['x'], { type: 'image/webp' }), info);
    expect(url).toBe('https://cdn.example/a.webp');
    expect(sent[0]!.url).toBe('/api/avatars');
    expect(sent[0]!.init.method).toBe('POST');
    expect(sent[0]!.init.headers).toEqual({ authorization: 'Bearer t' });
    const form = sent[0]!.init.body as FormData;
    expect((form.get('file') as File).name).toBe('photo.webp');
    expect(form.get('width')).toBe('256');
  });

  test('takes `src`, or the answer as text', async () => {
    const asSrc = uploadTo('/u', { fetch: fakeFetch('{"src":"/s.png"}').doFetch });
    expect(await asSrc(new Blob(['x']), info)).toBe('/s.png');
    const asText = uploadTo('/u', { field: 'image', fetch: fakeFetch(' /t.webp\n').doFetch });
    expect(await asText(new Blob(['x']), info)).toBe('/t.webp');
  });

  test('throws what the server said when it fails', async () => {
    const upload = uploadTo('/u', { fetch: fakeFetch('Too big', 413).doFetch });
    await expect(upload(new Blob(['x']), info)).rejects.toThrow('Too big');
  });
});
