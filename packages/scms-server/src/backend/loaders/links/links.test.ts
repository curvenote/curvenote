// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import { FetchLinkMetadataPayloadSchema } from '../../jobs/handlers/schemas.server.js';
import { LINK_METADATA_KEY_MAX, linkMetadataConfig } from './config.js';
import { externalWorkFromCsl } from './csl.js';
import {
  externalWorkOf,
  fetchDoiCsl,
  isLinkMetadataCurrent,
  linkMetadataKey,
  MAX_CSL_BODY_BYTES,
} from './metadata.server.js';

/** A posted-content record as doi.org returns it for a Crossref DOI (trimmed). */
const CROSSREF_PREPRINT = {
  type: 'posted-content',
  title: 'A  preprint\n about cells',
  author: [
    { given: 'Ada', family: 'Lovelace', ORCID: 'http://orcid.org/0000-0002-1825-009x' },
    { given: 'Alan', family: 'Turing' },
    { literal: 'The Cell Consortium' },
  ],
  institution: [{ name: 'Example Preprint Server' }],
  publisher: 'Example Publisher',
  posted: { 'date-parts': [[2026, 1, 5]] },
  DOI: '10.1101/2026.01.05.000001',
};

/** A dataset as doi.org returns it for a DataCite DOI (trimmed). */
const DATACITE_DATASET = {
  type: 'dataset',
  title: 'Imaging data',
  author: [{ family: 'Curie', given: 'Marie' }],
  issued: { 'date-parts': [[2025]] },
  publisher: 'Example Repository',
  'container-title': [],
};

describe('externalWorkFromCsl', () => {
  it('reads a Crossref preprint: its server, its posted date and ORCIDs as bare ids', () => {
    expect(externalWorkFromCsl(CROSSREF_PREPRINT, '10.1101/2026.01.05.000001')).toEqual({
      title: 'A preprint about cells',
      authors: [
        { name: 'Ada Lovelace', orcid: '0000-0002-1825-009X' },
        { name: 'Alan Turing' },
        { name: 'The Cell Consortium' },
      ],
      doi: '10.1101/2026.01.05.000001',
      date_published: '2026-01-05',
      container: 'Example Preprint Server',
      publisher: 'Example Publisher',
      type: 'posted-content',
    });
  });

  it('reads a DataCite record, with a date as precise as it gives', () => {
    expect(externalWorkFromCsl(DATACITE_DATASET, '10.0000/dataset.1')).toEqual({
      title: 'Imaging data',
      authors: [{ name: 'Marie Curie' }],
      doi: '10.0000/dataset.1',
      date_published: '2025',
      publisher: 'Example Repository',
      type: 'dataset',
    });
  });

  it('keeps a date only as precise as it is real: a day its month lacks is dropped', () => {
    const on = (parts: number[]) =>
      externalWorkFromCsl({ title: 'T', issued: { 'date-parts': [parts] } }, '10.1/x')
        ?.date_published;
    expect(on([2023, 2, 30])).toBe('2023-02');
    expect(on([2023, 2, 28])).toBe('2023-02-28');
    expect(on([2024, 2, 29])).toBe('2024-02-29');
    expect(on([2023, 4, 31])).toBe('2023-04');
    expect(on([2023, 13, 1])).toBe('2023');
    // A year past four digits doesn't parse as a date
    expect(on([300000, 1, 1])).toBeUndefined();
    expect(on([1e21, 1, 1])).toBeUndefined();
  });

  it('reads a record with no authors or date', () => {
    expect(externalWorkFromCsl({ title: ['Only a title'] }, '10.1/x')).toEqual({
      title: 'Only a title',
      authors: [],
      doi: '10.1/x',
    });
  });

  it('is null for a record with no title, or something that is not a record', () => {
    expect(externalWorkFromCsl({ author: [{ family: 'X' }] }, '10.1/x')).toBeNull();
    expect(externalWorkFromCsl([], '10.1/x')).toBeNull();
    expect(externalWorkFromCsl(null, '10.1/x')).toBeNull();
  });

  it('bounds what it echoes: overlong fields are cut and the author list is capped', () => {
    const work = externalWorkFromCsl(
      {
        title: 't'.repeat(5_000),
        'container-title': 'c'.repeat(5_000),
        publisher: 'p'.repeat(5_000),
        author: [
          { family: 'n'.repeat(1_000) },
          ...Array.from({ length: 1_000 }, (_, i) => ({ family: `Author${i}` })),
        ],
      },
      '10.1/x',
    );
    expect(work?.title).toHaveLength(1_024);
    expect(work?.container).toHaveLength(1_024);
    expect(work?.publisher).toHaveLength(1_024);
    expect(work?.authors).toHaveLength(200);
    expect(work?.authors?.[0]?.name).toHaveLength(256);
  });

  it('never cuts between the halves of an emoji, and caps the authors it can name', () => {
    const work = externalWorkFromCsl(
      {
        title: `${'a'.repeat(1_023)}😀`,
        // Unnamed authors don't take places in the cap
        author: [
          ...Array.from({ length: 50 }, () => ({})),
          ...Array.from({ length: 250 }, (_, i) => ({ family: `Author${i}` })),
        ],
      },
      '10.1/x',
    );
    expect(work?.title).toBe('a'.repeat(1_023));
    expect(work?.authors).toHaveLength(200);
    expect(work?.authors?.[0]?.name).toBe('Author0');
  });

  it('drops fields that are not strings instead of throwing on them', () => {
    expect(externalWorkFromCsl({ title: 123 }, '10.1/x')).toBeNull();
    expect(externalWorkFromCsl({ title: { name: 'x' } }, '10.1/x')).toBeNull();
    expect(
      externalWorkFromCsl(
        {
          title: 'T',
          'container-title': [42],
          institution: [{ name: 7 }],
          publisher: { name: 'x' },
          type: ['ok', 'unused'],
          issued: { 'date-parts': 'x' },
          posted: { 'date-parts': [[2025]] },
        },
        '10.1/x',
      ),
    ).toEqual({ title: 'T', authors: [], doi: '10.1/x', date_published: '2025', type: 'ok' });
  });

  it('drops authors it cannot name instead of throwing on their fields', () => {
    expect(
      externalWorkFromCsl(
        {
          title: 'T',
          author: [
            { family: 'a', ORCID: 5 },
            { family: ['a'] },
            { literal: { text: 'x' }, name: 9, given: {}, family: [] },
            42,
            { family: 'Real' },
          ],
        },
        '10.1/x',
      ),
    ).toEqual({
      title: 'T',
      authors: [{ name: 'a' }, { name: 'Real' }],
      doi: '10.1/x',
    });
  });
});

describe('linkMetadataKey', () => {
  it('is the normalized DOI, without a dropped version suffix, and null for anything else', () => {
    expect(linkMetadataKey('doi', 'https://doi.org/10.1101/2026.01.05.000001v2')).toBe(
      'doi:10.1101/2026.01.05.000001',
    );
    expect(linkMetadataKey('doi', 'not a doi')).toBeNull();
    expect(linkMetadataKey('pmid', '123')).toBeNull();
  });

  it('is null for a DOI with a dot segment or one that would break the job payload bound', () => {
    expect(linkMetadataKey('doi', '10.1234/../../../etc/passwd')).toBeNull();
    expect(linkMetadataKey('doi', `10.1234/${'a'.repeat(497)}`)).toBeNull();
    expect(linkMetadataKey('doi', 'https://doi.org/10.1234/a/%2E%2E/b')).toBeNull();
  });

  it('keeps the longest DOI it allows inside the job payload bound', () => {
    const longest = linkMetadataKey('doi', `10.1234/${'a'.repeat(488)}`);
    expect(longest).toHaveLength(LINK_METADATA_KEY_MAX);
    expect(
      FetchLinkMetadataPayloadSchema.safeParse({ keys: [longest] }).success &&
        !FetchLinkMetadataPayloadSchema.safeParse({ keys: [`${longest}a`] }).success,
    ).toBe(true);
  });
});

describe('linkMetadataConfig', () => {
  it('defaults to found rows that never expire, missing for a day, failed for ten minutes, the support address and 5 requests a second', () => {
    expect(linkMetadataConfig({})).toEqual({
      ttlMinutes: { found: null, missing: 1440, failed: 10 },
      contactEmail: 'support@curvenote.com',
      requestsPerSecond: 5,
    });
  });

  it('takes times, a contact and a request rate from api.linkMetadata, and ignores unusable values', () => {
    expect(
      linkMetadataConfig({
        api: {
          linkMetadata: {
            contactEmail: ' ops@example.org ',
            requestsPerSecond: 8,
            ttlMinutes: { found: 60 * 24 * 30, missing: null, failed: -5 },
          },
        },
      }),
    ).toEqual({
      ttlMinutes: { found: 43200, missing: null, failed: 10 },
      contactEmail: 'ops@example.org',
      requestsPerSecond: 8,
    });
    expect(linkMetadataConfig({ api: { linkMetadata: { requestsPerSecond: 0.5 } } })).toMatchObject(
      {
        requestsPerSecond: 5,
      },
    );
  });
});

describe('isLinkMetadataCurrent', () => {
  const row = {
    key: 'doi:10.1/x',
    source: 'doi.org',
    status: 'found' as const,
    data: {},
    fetched_at: '',
  };
  it('is current with no expiry, or one still ahead', () => {
    const now = new Date('2026-02-01T00:00:00Z');
    expect(isLinkMetadataCurrent({ ...row, expires_at: null }, now)).toBe(true);
    expect(isLinkMetadataCurrent({ ...row, expires_at: '2026-02-02T00:00:00.000Z' }, now)).toBe(
      true,
    );
    expect(isLinkMetadataCurrent({ ...row, expires_at: '2026-01-31T00:00:00.000Z' }, now)).toBe(
      false,
    );
  });

  it('gives external work only for a found doi.org row', () => {
    const found = { ...row, data: { title: 'T' }, expires_at: null };
    expect(externalWorkOf(found)).toMatchObject({ title: 'T', doi: '10.1/x' });
    expect(externalWorkOf({ ...found, status: 'missing' })).toBeNull();
    expect(externalWorkOf(undefined)).toBeNull();
  });

  it('is null for a found row whose data it cannot shape, instead of throwing', () => {
    const weird = { ...row, data: { title: ['t', 1], issued: 'never' }, expires_at: null };
    expect(externalWorkOf(weird)).not.toBeNull(); // a title it can still read
    expect(externalWorkOf({ ...weird, data: { title: {} } })).toBeNull();
  });
});

describe('fetchDoiCsl', () => {
  const respond = (status: number, body?: unknown) =>
    vi.fn(
      async () => new Response(body === undefined ? null : JSON.stringify(body), { status }),
    ) as unknown as typeof fetch;

  it('asks doi.org for CSL-JSON, with the contact in the user agent', async () => {
    const fetch = respond(200, CROSSREF_PREPRINT);
    await expect(
      fetchDoiCsl('10.1101/2026.01.05.000001', { fetch, contactEmail: 'ops@example.org' }),
    ).resolves.toEqual({ status: 'found', data: CROSSREF_PREPRINT });
    const [url, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe('https://doi.org/10.1101/2026.01.05.000001');
    expect(new Headers(init.headers).get('Accept')).toBe('application/vnd.citationstyles.csl+json');
    expect(new Headers(init.headers).get('User-Agent')).toBe(
      'Curvenote-SCMS (mailto:ops@example.org)',
    );
    expect(init.redirect).toBe('manual');
  });

  it('follows a redirect to a registration agency, and refuses one anywhere else', async () => {
    const seeOther = (location: string) =>
      new Response(null, { status: 303, headers: { location } });
    // doi.org sends Crossref DOIs on to its registry: that hop is fetched
    const crossref = vi
      .fn()
      .mockResolvedValueOnce(seeOther('https://data.crossref.org/10.1%2Fx'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(CROSSREF_PREPRINT), { status: 200 }),
      ) as unknown as typeof globalThis.fetch;
    await expect(fetchDoiCsl('10.1/x', { fetch: crossref })).resolves.toEqual({
      status: 'found',
      data: CROSSREF_PREPRINT,
    });
    expect((crossref as unknown as ReturnType<typeof vi.fn>).mock.calls.map(([u]) => u)).toEqual([
      'https://doi.org/10.1/x',
      'https://data.crossref.org/10.1%2Fx',
    ]);
    // A redirect anywhere else is refused without ever being fetched
    for (const location of [
      'http://data.crossref.org/10.1/x', // not https
      'https://169.254.169.254/latest/meta-data',
      'https://crossref.org.evil.example/10.1/x', // a look-alike, not a suffix
      'https://publisher.example/10.1/x',
      // fetch would throw on credentials: refused here, so it's a refusal and not a network failure
      'https://evil.example@api.crossref.org/10.1/x',
      'https://api.crossref.org:8443/10.1/x', // not the default port
    ]) {
      const fetch = vi.fn(async () => seeOther(location)) as unknown as typeof globalThis.fetch;
      await expect(fetchDoiCsl('10.1/x', { fetch })).resolves.toMatchObject({
        status: 'missing',
        data: { reason: 'redirect' },
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    }
    // The refused host is recorded for diagnosis
    const internal = vi.fn(async () =>
      seeOther('https://169.254.169.254/latest/meta-data'),
    ) as unknown as typeof globalThis.fetch;
    await expect(fetchDoiCsl('10.1/x', { fetch: internal })).resolves.toMatchObject({
      status: 'missing',
      data: { reason: 'redirect', host: '169.254.169.254' },
    });
    // JaLC's metadata service is followed too
    const jalc = vi
      .fn()
      .mockResolvedValueOnce(seeOther('https://japanlinkcenter.org/data/10.1/x'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(CROSSREF_PREPRINT), { status: 200 }),
      ) as unknown as typeof globalThis.fetch;
    await expect(fetchDoiCsl('10.1/x', { fetch: jalc })).resolves.toMatchObject({
      status: 'found',
    });
  });

  it('gives up on a chain that keeps redirecting, and says it was the chain', async () => {
    let hop = 0;
    const chain = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: `https://api.crossref.org/${(hop += 1)}` },
        }),
    ) as unknown as typeof globalThis.fetch;
    await expect(fetchDoiCsl('10.1/x', { fetch: chain })).resolves.toMatchObject({
      status: 'missing',
      data: { reason: 'too-many-redirects', host: 'api.crossref.org' },
    });
    // The ask plus MAX_REDIRECTS hops, each to the last one's Location
    expect((chain as unknown as ReturnType<typeof vi.fn>).mock.calls.map(([u]) => u)).toEqual([
      'https://doi.org/10.1/x',
      'https://api.crossref.org/1',
      'https://api.crossref.org/2',
      'https://api.crossref.org/3',
      'https://api.crossref.org/4',
    ]);
  });

  it('is failed, not missing, for a 3xx with no usable Location, so it keeps a found row', async () => {
    for (const response of [
      new Response(null, { status: 302 }), // no Location at all
      new Response(null, { status: 302, headers: { location: 'http://[' } }), // unparseable
    ]) {
      const fetch = vi.fn(async () => response) as unknown as typeof globalThis.fetch;
      await expect(fetchDoiCsl('10.1/x', { fetch })).resolves.toMatchObject({
        status: 'failed',
        data: { reason: 'http', status: 302 },
      });
    }
  });

  /** A clock that moves 120 ms each time it is read, so elapsed_ms is known. */
  const ticking = () => {
    let at = 0;
    return () => (at += 120) - 120;
  };
  /** fetch's own error: a bare `TypeError: fetch failed`, with the reason in `cause`. */
  const withCause = (cause: Error) => Object.assign(new TypeError('fetch failed'), { cause });
  const failing = (error: Error) =>
    vi.fn(async () => {
      throw error;
    }) as unknown as typeof globalThis.fetch;

  it('is missing for an unknown DOI or one with no CSL-JSON, and says which', async () => {
    await expect(fetchDoiCsl('10.1/x', { fetch: respond(404), now: ticking() })).resolves.toEqual({
      status: 'missing',
      data: { reason: 'http', status: 404, elapsed_ms: 120 },
    });
    await expect(fetchDoiCsl('10.1/x', { fetch: respond(406) })).resolves.toMatchObject({
      status: 'missing',
      data: { reason: 'http', status: 406 },
    });
  });

  it('is failed for a rate limit or a server error, with the status and any Retry-After', async () => {
    const limited = vi.fn(
      async () => new Response(null, { status: 429, headers: { 'Retry-After': '30' } }),
    ) as unknown as typeof globalThis.fetch;
    await expect(fetchDoiCsl('10.1/x', { fetch: limited, now: ticking() })).resolves.toEqual({
      status: 'failed',
      data: { reason: 'http', status: 429, retry_after: '30', elapsed_ms: 120 },
    });
    const unavailable = vi.fn(
      async () => new Response(null, { status: 503, headers: { 'Retry-After': '120' } }),
    ) as unknown as typeof globalThis.fetch;
    await expect(fetchDoiCsl('10.1/x', { fetch: unavailable })).resolves.toMatchObject({
      status: 'failed',
      data: { reason: 'http', status: 503, retry_after: '120' },
    });
  });

  it('names the host that answered, which after a redirect is the registry, not doi.org', async () => {
    const redirected = vi.fn(async () => {
      const response = new Response(null, { status: 429 });
      // A followed redirect leaves the final URL on the response
      Object.defineProperty(response, 'url', {
        value: 'https://api.crossref.org/v1/works/10.1%2Fx/transform',
      });
      return response;
    }) as unknown as typeof globalThis.fetch;
    await expect(fetchDoiCsl('10.1/x', { fetch: redirected })).resolves.toMatchObject({
      status: 'failed',
      data: { reason: 'http', status: 429, host: 'api.crossref.org' },
    });
  });

  it('is failed for a timeout, a network error, or a body that is not a record, and says which', async () => {
    const cases: [typeof globalThis.fetch, object][] = [
      [failing(new DOMException('timed out', 'TimeoutError')), { reason: 'timeout' }],
      [
        failing(withCause(Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }))),
        { reason: 'network', code: 'ECONNRESET', message: 'read ECONNRESET' },
      ],
      // undici's cause can have a message and no code
      [failing(withCause(new Error('bad port'))), { reason: 'network', message: 'bad port' }],
      [failing(new TypeError('fetch failed')), { reason: 'network', message: 'fetch failed' }],
      [
        failing(withCause(new Error('x'.repeat(500)))),
        { reason: 'network', message: 'x'.repeat(200) },
      ],
      [respond(200, ['not', 'a', 'record']), { reason: 'not-a-record' }],
      [
        vi.fn(async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch,
        { reason: 'invalid-json' },
      ],
    ];
    for (const [fetchImpl, data] of cases) {
      await expect(fetchDoiCsl('10.1/x', { fetch: fetchImpl })).resolves.toEqual({
        status: 'failed',
        data: { ...data, elapsed_ms: expect.any(Number) },
      });
    }
  });

  it('is missing for a body over the byte cap, declared or discovered while streaming', async () => {
    // A declared length over the cap is refused without reading the body
    const oversizedDeclared = vi.fn(
      async () =>
        new Response('{}', {
          status: 200,
          headers: { 'content-length': String(MAX_CSL_BODY_BYTES + 1) },
        }),
    ) as unknown as typeof fetch;
    // An undeclared or dishonest length is caught as the body streams
    const oversizedStreamed = vi.fn(async () => {
      const chunk = new Uint8Array(64 * 1024);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (let i = 0; i < 20; i += 1) controller.enqueue(chunk);
          controller.close();
        },
      });
      return new Response(body, { status: 200 });
    }) as unknown as typeof fetch;
    for (const oversized of [oversizedDeclared, oversizedStreamed]) {
      await expect(fetchDoiCsl('10.1/x', { fetch: oversized })).resolves.toEqual({
        status: 'missing',
        data: { reason: 'too-large', elapsed_ms: expect.any(Number) },
      });
    }
    // A body just under the cap is read normally
    const under = { title: 'x'.repeat(MAX_CSL_BODY_BYTES - 100) };
    const fetch = respond(200, under);
    await expect(fetchDoiCsl('10.1/x', { fetch })).resolves.toEqual({
      status: 'found',
      data: under,
    });
  });

  it('stops downloading a body it will not read', async () => {
    const answers: [number, Record<string, string>][] = [
      [404, {}],
      [429, {}],
      [503, {}],
      [200, { 'content-length': String(MAX_CSL_BODY_BYTES + 1) }],
    ];
    for (const [status, headers] of answers) {
      const cancel = vi.fn();
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.enqueue(new Uint8Array(1024));
        },
        cancel,
      });
      const fetch = vi.fn(
        async () => new Response(body, { status, headers }),
      ) as unknown as typeof globalThis.fetch;
      await fetchDoiCsl('10.1/x', { fetch });
      expect(cancel).toHaveBeenCalled();
    }
  });
});
