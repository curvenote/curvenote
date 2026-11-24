// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import { REDACTED, redact, redactAttributes, redactUrl } from './redact';

/**
 * What a worker logs never carries a handshake, an Authorization or bearer
 * value, or the query string (signature, token) of a URL. Everything else is logged as it is.
 */
describe('redact', () => {
  it('redacts values of secret-looking keys, whatever their case', () => {
    expect(
      redact({
        handshake: 'hs-1',
        Authorization: 'Bearer abc',
        token: 'tok-1',
        accessToken: 'tok-2',
        signature: 'sig-1',
        clientSecret: 's-1',
        password: 'p-1',
        cookie: 'c-1',
        apiKey: 'k-1',
      }),
    ).toEqual({
      handshake: REDACTED,
      Authorization: REDACTED,
      token: REDACTED,
      accessToken: REDACTED,
      signature: REDACTED,
      clientSecret: REDACTED,
      password: REDACTED,
      cookie: REDACTED,
      apiKey: REDACTED,
    });
  });

  it('leaves non-secret fields untouched', () => {
    const value = {
      jobUrl: 'https://scms.test/v1/jobs/job-1',
      userId: 'user-1',
      successState: 'PUBLISHED',
      count: 3,
      ok: true,
      none: null,
      cdnKey: 'key-1',
      taskId: 'task-1',
    };
    expect(redact(value)).toEqual(value);
  });

  it('redacts inside nested objects and arrays', () => {
    expect(
      redact({
        outer: { inner: { handshake: 'hs-1', name: 'a' } },
        list: [{ token: 'tok-1', id: 1 }, 'plain', ['https://x.test/a?token=t']],
      }),
    ).toEqual({
      outer: { inner: { handshake: REDACTED, name: 'a' } },
      list: [{ token: REDACTED, id: 1 }, 'plain', [`https://x.test/a?${REDACTED}`]],
    });
  });

  it('drops the query string of every URL in a string value, wherever it appears', () => {
    expect(
      redact({
        reportUrl: 'https://proofig.test/report/1?token=prooftok',
        signedUrl: 'https://storage.test/b/o.pdf?X-Goog-Algorithm=x&X-Goog-Signature=sigabc',
        message: 'Failed to fetch https://storage.test/b/o.pdf?sig=sigabc&se=1 (timeout)',
      }),
    ).toEqual({
      reportUrl: `https://proofig.test/report/1?${REDACTED}`,
      signedUrl: `https://storage.test/b/o.pdf?${REDACTED}`,
      message: `Failed to fetch https://storage.test/b/o.pdf?${REDACTED} (timeout)`,
    });
  });

  it('redacts a bearer value inside a string', () => {
    const out = redact('sent Authorization: Bearer eyJhbGciOi.abc.def to the SCMS');
    expect(out).not.toContain('eyJhbGciOi');
    expect(out).not.toContain('Bearer');
  });

  it('does not change its input', () => {
    const input = { handshake: 'hs-1', nested: { token: 't' } };
    redact(input);
    expect(input).toEqual({ handshake: 'hs-1', nested: { token: 't' } });
  });

  it('keeps an Error readable and redacts its message', () => {
    const out = redact(new Error('GET https://x.test/a?token=prooftok failed')) as Record<
      string,
      unknown
    >;
    expect(out.name).toBe('Error');
    expect(out.message).toBe(`GET https://x.test/a?${REDACTED} failed`);
    expect(JSON.stringify(out)).not.toContain('prooftok');
  });

  it('survives a circular reference', () => {
    const a: Record<string, unknown> = { id: 'a', handshake: 'hs' };
    a.self = a;
    expect(() => JSON.stringify(redact(a))).not.toThrow();
    expect(JSON.stringify(redact(a))).not.toContain('"hs"');
  });
});

describe('redactAttributes', () => {
  it('redacts the handshake of Pub/Sub attributes and keeps the rest', () => {
    expect(
      redactAttributes({
        jobUrl: 'https://scms.test/v1/jobs/job-1',
        statusUrl: 'https://scms.test/v1/sites/s/submissions/sub-1/status',
        handshake: 'secret-token-123',
        userId: 'user-1',
        job_id: 'job-1',
      }),
    ).toEqual({
      jobUrl: 'https://scms.test/v1/jobs/job-1',
      statusUrl: 'https://scms.test/v1/sites/s/submissions/sub-1/status',
      handshake: REDACTED,
      userId: 'user-1',
      job_id: 'job-1',
    });
  });

  it('is an empty object for no attributes', () => {
    expect(redactAttributes(undefined)).toEqual({});
  });
});

describe('redactUrl', () => {
  it('keeps origin and path and drops the query and fragment', () => {
    expect(redactUrl('https://storage.test/b/o.pdf?X-Goog-Signature=abc#frag')).toBe(
      `https://storage.test/b/o.pdf?${REDACTED}`,
    );
  });

  it('leaves a URL without a query as it is', () => {
    expect(redactUrl('https://scms.test/v1/jobs/job-1')).toBe('https://scms.test/v1/jobs/job-1');
  });
});

/**
 * forms once left unredacted, and the over-redaction and
 * structure loss the reviewer found.
 */
describe('redact: credentials in free text', () => {
  const JWT =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqb2JJZCI6ImpvYi0xIn0.c2lnbmF0dXJlLXZhbHVlLXg';

  it('0.5-2: redacts a bare JWT, also inside a URL path', () => {
    for (const text of [
      `handshake was ${JWT} for job-1`,
      `GET https://scms.test/v1/preview/${JWT}/file failed`,
    ]) {
      const out = redact(text) as string;
      expect(out).not.toContain('c2lnbmF0dXJlLXZhbHVlLXg');
      expect(out).not.toContain('eyJqb2JJZCI6');
    }
    expect(redact(`GET https://scms.test/v1/preview/${JWT}/file failed`)).toBe(
      `GET https://scms.test/v1/preview/${REDACTED}/file failed`,
    );
  });

  it('redacts Basic credentials, quoted Bearer values and Authorization: forms', () => {
    const cases = [
      'Authorization: Basic dXNlcjpwYXNzd29yZDEyMw==',
      'sent Basic dXNlcjpwYXNzd29yZDEyMw== upstream',
      'header Bearer "quotedtok123" was refused',
      "header Bearer 'quotedtok123' was refused",
      'Authorization:quotedtok123',
      'authorization = quotedtok123',
      'x-api-key: quotedtok123',
    ];
    for (const text of cases) {
      const out = redact(text) as string;
      expect(out, text).not.toContain('dXNlcjpwYXNzd29yZDEyMw');
      expect(out, text).not.toContain('quotedtok123');
    }
    expect(redact('Authorization:quotedtok123')).toBe(`Authorization:${REDACTED}`);
  });

  it('redacts URL userinfo, keeping scheme and host', () => {
    expect(redact('connect https://user:hunter2pw@db.test:5432/x failed')).toBe(
      `connect https://${REDACTED}@db.test:5432/x failed`,
    );
    expect(redact('postgresql://postgres:hunter2pw@db.test/postgres')).not.toContain('hunter2pw');
  });

  it('redacts token= / key= style pairs outside a URL, by whole key word', () => {
    const out = redact(
      'retry with token=tok123abc key=key123abc api_key=apk123 password=pw123 tokenCount=42 signatureRequired=true',
    ) as string;
    for (const secret of ['tok123abc', 'key123abc', 'apk123', 'pw123']) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain('tokenCount=42');
    expect(out).toContain('signatureRequired=true');
  });

  it('redacts JSON held inside a string, whole or embedded', () => {
    const whole = redact('{"token":"jsontok123","name":"paper","nested":{"handshake":"hs123"}}');
    expect(typeof whole).toBe('string');
    expect(whole).not.toContain('jsontok123');
    expect(whole).not.toContain('hs123');
    expect(JSON.parse(whole as string).name).toBe('paper');
    const embedded = redact('SCMS said 401 body={"error":"bad","handshake":"hs123"} at 12:00');
    expect(embedded).not.toContain('hs123');
    expect(embedded).toContain('"error":"bad"');
  });

  it('drops the query of non-http, protocol-relative and percent-encoded URLs', () => {
    const cases: [string, string][] = [
      ['gs://bucket/o.pdf?X-Goog-Signature=sigq1', 'sigq1'],
      ['wss://relay.test/socket?token=sigq2', 'sigq2'],
      ['fetch //cdn.test/o.pdf?sig=sigq3 failed', 'sigq3'],
      ['redirect=https%3A%2F%2Fstorage.test%2Fo.pdf%3FX-Goog-Signature%3Dsigq4%26x%3D1', 'sigq4'],
    ];
    for (const [text, secret] of cases) {
      const out = redact(text) as string;
      expect(out, text).not.toContain(secret);
    }
    expect(redact('gs://bucket/o.pdf?X-Goog-Signature=sigq1')).toBe(
      `gs://bucket/o.pdf?${REDACTED}`,
    );
  });

  it('leaves ordinary text alone', () => {
    const text = 'Basic setup done; converted 3 files from //comments? no. tokenCount=4';
    expect(redact(text)).toBe(text);
  });
});

describe('redact: keys', () => {
  it('0.5-2: redacts jwt, sig, auth, pass, passwd, private_key, bearer and session keys', () => {
    const out = redact({
      jwt: 'v1',
      sig: 'v2',
      auth: { user: 'u', pass: 'v3' },
      passwd: 'v4',
      private_key: 'v5',
      privateKey: 'v6',
      bearer: 'v7',
      session: 'v8',
      'x-api-key': 'v9',
    });
    const text = JSON.stringify(out);
    for (const v of ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9']) {
      expect(text).not.toContain(`"${v}"`);
    }
  });

  it('does not redact keys that only contain a secret word (tokenCount, signatureRequired)', () => {
    const value = {
      tokenCount: 1200,
      signatureRequired: true,
      passCount: 3,
      sessionId: 'session-1',
      authorName: 'A. Author',
      keyword: 'genomics',
      cdnKey: 'key-1',
    };
    expect(redact(value)).toEqual(value);
  });
});

describe('redact: structure', () => {
  it("keeps an Error's cause, numeric status and code, redacted", () => {
    const cause = Object.assign(new Error('connect https://u:pw123@db.test failed'), {
      code: 'ECONNREFUSED',
    });
    const err = Object.assign(new Error('Request failed', { cause }), {
      status: 503,
      code: 'E_UPSTREAM',
    });
    const out = redact(err) as Record<string, any>;
    expect(out.status).toBe(503);
    expect(out.code).toBe('E_UPSTREAM');
    expect(out.cause?.code).toBe('ECONNREFUSED');
    expect(out.cause?.message).toBe(`connect https://${REDACTED}@db.test failed`);
  });

  it('marks only real cycles: an object referenced twice is not a cycle', () => {
    const shared = { id: 'shared', token: 't' };
    const out = redact({ a: shared, b: shared }) as Record<string, unknown>;
    expect(out).toEqual({
      a: { id: 'shared', token: REDACTED },
      b: { id: 'shared', token: REDACTED },
    });
    const loop: Record<string, unknown> = { id: 'loop' };
    loop.self = loop;
    expect((redact(loop) as Record<string, unknown>).self).toBe('[circular]');
  });

  it('does not overflow the stack on very deep nesting', () => {
    let deep: Record<string, unknown> = { token: 'deeptok' };
    for (let i = 0; i < 20000; i += 1) deep = { next: deep };
    let out: unknown;
    expect(() => {
      out = redact(deep);
    }).not.toThrow();
    expect(JSON.stringify(out)).not.toContain('deeptok');
  });
});
