// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createFileTransport } from './fileTransport.server.js';

const FILE_URL = 'https://sender.example/files/1';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('createFileTransport', () => {
  test('a file download is given four minutes, body included, not the ten seconds of a message', async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    const fake = vi.fn<typeof fetch>(async () => new Response('file'));
    vi.stubGlobal('fetch', fake);
    await createFileTransport()(new Request(FILE_URL));
    expect(timeout).toHaveBeenCalledWith(240_000);
    const init = fake.mock.calls[0]?.[1];
    expect(init?.redirect).toBe('manual');
    limit.abort();
    expect(init?.signal?.aborted).toBe(true);
  });
});
