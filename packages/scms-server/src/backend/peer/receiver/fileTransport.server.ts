import type { Transport } from '@curvenote/scms-peer';

export const FILE_FETCH_TIMEOUT_MS = 4 * 60 * 1000;

export function createFileTransport(): Transport {
  return (request) => {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(FILE_FETCH_TIMEOUT_MS)]);
    return fetch(request, { signal, redirect: 'manual' });
  };
}
