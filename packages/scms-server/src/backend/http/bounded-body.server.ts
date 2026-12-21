/** Thrown by `readBoundedBytes` when the body passes its byte cap. */
export class BodyTooLargeError extends Error {}

/** An unread body keeps streaming after the fetch returns, holding its connection. */
export async function discard(response: Response) {
  await response.body?.cancel().catch(() => {});
}

/**
 * The response body as bytes, or a throw once it is over `maxBytes`. `response.arrayBuffer()`
 * alone has no size limit, so the body is read by chunks and counted: a declared length over the
 * cap is refused up front, and an undeclared or dishonest length is caught as it streams.
 */
export async function readBoundedBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length'));
  if (declared > maxBytes) {
    await discard(response);
    throw new BodyTooLargeError('response body too large');
  }
  const body = response.body;
  if (!body) {
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.byteLength > maxBytes) {
      throw new BodyTooLargeError('response body too large');
    }
    return bytes;
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > maxBytes) {
        throw new BodyTooLargeError('response body too large');
      }
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
