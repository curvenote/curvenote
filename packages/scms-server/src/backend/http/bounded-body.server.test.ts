// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { BodyTooLargeError, readBoundedBytes } from './bounded-body.server.js';

function streamOf(chunks: Uint8Array[], onCancel: () => void) {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < chunks.length) {
        controller.enqueue(chunks[i++]);
      } else {
        controller.close();
      }
    },
    cancel() {
      onCancel();
    },
  });
}

describe('readBoundedBytes', () => {
  it('returns the bytes of a body under the cap', async () => {
    const response = new Response(new Uint8Array([1, 2, 3]));
    const bytes = await readBoundedBytes(response, 10);
    expect(Array.from(bytes)).toEqual([1, 2, 3]);
  });

  it('refuses a declared length over the cap without reading', async () => {
    let canceled = false;
    const body = streamOf([new Uint8Array(20)], () => {
      canceled = true;
    });
    const response = new Response(body, { headers: { 'content-length': '20' } });
    await expect(readBoundedBytes(response, 10)).rejects.toBeInstanceOf(BodyTooLargeError);
    expect(canceled).toBe(true);
  });

  it('refuses a streamed body that passes the cap', async () => {
    let canceled = false;
    const body = streamOf([new Uint8Array(6), new Uint8Array(6)], () => {
      canceled = true;
    });
    const response = new Response(body);
    await expect(readBoundedBytes(response, 10)).rejects.toBeInstanceOf(BodyTooLargeError);
    expect(canceled).toBe(true);
  });
});
