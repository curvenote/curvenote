// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';
import { doiOrgHasDoi } from './doiOrg.server.js';

const doi = '10.63765/ggra7752';
const fakeFetch = (status: number) =>
  vi.fn(async () => new Response('{}', { status })) as unknown as typeof fetch;

describe('doiOrgHasDoi', () => {
  test('asks the doi.org handle API about the DOI', async () => {
    const f = fakeFetch(200);
    expect(await doiOrgHasDoi(doi, { fetch: f })).toBe(true);
    expect(String((f as any).mock.calls[0][0])).toBe(
      'https://doi.org/api/handles/10.63765%2Fggra7752',
    );
    expect((f as any).mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  test('is false while doi.org answers 404', async () => {
    expect(await doiOrgHasDoi(doi, { fetch: fakeFetch(404) })).toBe(false);
  });

  test('is false when doi.org fails or never answers', async () => {
    expect(await doiOrgHasDoi(doi, { fetch: fakeFetch(503) })).toBe(false);
    const timeout = vi.fn(() =>
      Promise.reject(new DOMException('timed out', 'TimeoutError')),
    ) as unknown as typeof fetch;
    expect(await doiOrgHasDoi(doi, { fetch: timeout })).toBe(false);
  });
});
