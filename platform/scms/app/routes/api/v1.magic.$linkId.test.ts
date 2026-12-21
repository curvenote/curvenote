/* eslint-disable import/no-extraneous-dependencies */
/**
 * Unit tests for `GET /v1/magic/:linkId`.
 *
 * Covers link lookup, type-handler dispatch, atomic validation, redirect vs JSON output
 * (including creator privacy — display name only), request header forwarding, analytics
 * resilience, and error handling.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TrackEvent } from '@curvenote/scms-core';

const withContext = vi.fn();
const getMagicLink = vi.fn();
const validateAndLogAccess = vi.fn();
const logAccess = vi.fn();
const getHandler = vi.fn();
const getPrismaClient = vi.fn();
const findUniqueUser = vi.fn();
const trackEvent = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    withContext: (...args: unknown[]) => withContext(...args),
    getMagicLink: (...args: unknown[]) => getMagicLink(...args),
    validateAndLogAccess: (...args: unknown[]) => validateAndLogAccess(...args),
    logAccess: (...args: unknown[]) => logAccess(...args),
    getHandler: (...args: unknown[]) => getHandler(...args),
    getPrismaClient: (...args: unknown[]) => getPrismaClient(...args),
  };
});

const { loader } = await import('./v1.magic.$linkId');

const MAGIC_LINK = {
  id: 'link-1',
  type: 'SUBMISSION_PREVIEW',
  created_by_id: 'user-1',
  date_created: '2026-12-01T00:00:00.000Z',
  expiry: '2026-12-31T00:00:00.000Z',
  revoked: false,
  data: { submissionId: 'sub-1', siteName: 'test-site' },
};

function makeArgs(
  options: {
    linkId?: string;
    query?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const linkId = 'linkId' in options ? options.linkId : 'link-1';
  const query = options.query ? `?${options.query}` : '';
  const path = linkId ? `/v1/magic/${linkId}` : '/v1/magic/';
  return {
    params: linkId === undefined ? {} : { linkId },
    request: new Request(`https://app.example.com${path}${query}`, {
      method: 'GET',
      headers: options.headers,
    }),
  } as never;
}

describe('GET /v1/magic/:linkId loader', () => {
  let handlerHandle: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    handlerHandle = vi.fn().mockResolvedValue('https://test-site.example.com/preview/sub-1');
    trackEvent.mockResolvedValue(undefined);
    withContext.mockResolvedValue({ user: null, trackEvent });
    getMagicLink.mockResolvedValue(MAGIC_LINK);
    getHandler.mockReturnValue({ handle: handlerHandle });
    validateAndLogAccess.mockResolvedValue({ valid: true });
    logAccess.mockResolvedValue(undefined);
    findUniqueUser.mockResolvedValue({ display_name: 'Ada Lovelace' });
    getPrismaClient.mockResolvedValue({ user: { findUnique: findUniqueUser } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws 404 when linkId param is missing', async () => {
    const thrown = await loader(makeArgs({ linkId: undefined })).catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
    expect(getMagicLink).not.toHaveBeenCalled();
  });

  it('throws 404 and tracks anonymous failure when the magic link does not exist', async () => {
    getMagicLink.mockResolvedValue(null);

    const thrown = await loader(makeArgs()).catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
    expect(logAccess).not.toHaveBeenCalled();
    expect(validateAndLogAccess).not.toHaveBeenCalled();
    expect(trackEvent).toHaveBeenCalledWith(
      TrackEvent.MAGIC_LINK_ACCESS_FAILED,
      { linkId: 'link-1', reason: 'Link not found' },
      { anonymous: true },
    );
  });

  it('throws 404 and logs failure when the magic link type has no registered handler', async () => {
    getHandler.mockReturnValue(null);

    const thrown = await loader(
      makeArgs({ headers: { 'x-real-ip': '203.0.113.10', 'user-agent': 'TestBrowser/1.0' } }),
    ).catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
    expect(logAccess).toHaveBeenCalledWith('link-1', {
      ipAddress: '203.0.113.10',
      userAgent: 'TestBrowser/1.0',
      success: false,
      errorMessage: 'Unknown magic link type: SUBMISSION_PREVIEW',
    });
    expect(validateAndLogAccess).not.toHaveBeenCalled();
    expect(trackEvent).toHaveBeenCalledWith(
      TrackEvent.MAGIC_LINK_ACCESS_FAILED,
      {
        linkId: 'link-1',
        linkType: 'SUBMISSION_PREVIEW',
        reason: 'Unknown magic link type: SUBMISSION_PREVIEW',
      },
      { anonymous: true },
    );
  });

  it('throws 403 with the validation reason when the link is expired or revoked', async () => {
    validateAndLogAccess.mockResolvedValue({ valid: false, reason: 'This link has expired' });

    const thrown = await loader(makeArgs()).catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(Response);
    const res = thrown as Response;
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ message: 'This link has expired' });
    expect(handlerHandle).not.toHaveBeenCalled();
    expect(trackEvent).toHaveBeenCalledWith(
      TrackEvent.MAGIC_LINK_ACCESS_FAILED,
      {
        linkId: 'link-1',
        linkType: 'SUBMISSION_PREVIEW',
        reason: 'This link has expired',
      },
      { anonymous: true },
    );
  });

  it('uses a default 403 message when validation fails without a reason', async () => {
    validateAndLogAccess.mockResolvedValue({ valid: false });

    const thrown = await loader(makeArgs()).catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(Response);
    const res = thrown as Response;
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ message: 'This link is no longer valid' });
  });

  it('redirects to the handler URL by default and forwards IP and user-agent headers', async () => {
    const result = await loader(
      makeArgs({
        headers: {
          'x-forwarded-for': '198.51.100.7',
          'x-real-ip': '203.0.113.10',
          'user-agent': 'CurvenoteTest/2.0',
        },
      }),
    );

    expect(result).toBeInstanceOf(Response);
    const res = result as Response;
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('https://test-site.example.com/preview/sub-1');
    expect(validateAndLogAccess).toHaveBeenCalledWith('link-1', {
      ipAddress: '198.51.100.7',
      userAgent: 'CurvenoteTest/2.0',
      success: true,
    });
    expect(handlerHandle).toHaveBeenCalledWith(MAGIC_LINK, expect.any(Object), {
      ipAddress: '198.51.100.7',
      userAgent: 'CurvenoteTest/2.0',
    });
    expect(trackEvent).toHaveBeenCalledWith(
      TrackEvent.MAGIC_LINK_ACCESSED,
      {
        linkId: 'link-1',
        linkType: 'SUBMISSION_PREVIEW',
        submissionId: 'sub-1',
        siteName: 'test-site',
        format: 'redirect',
      },
      { anonymous: true },
    );
  });

  it('returns link metadata and target URL when format=json (case-insensitive) exposing only creator display_name', async () => {
    withContext.mockResolvedValue({ user: { id: 'viewer-1' }, trackEvent });

    const result = (await loader(makeArgs({ query: 'format=JSON&extra=ignored' }))) as {
      data: Record<string, unknown>;
    };

    expect(findUniqueUser).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { display_name: true },
    });
    expect(result.data).toEqual({
      link: {
        id: 'link-1',
        type: 'SUBMISSION_PREVIEW',
        created: '2026-12-01T00:00:00.000Z',
        created_by: { name: 'Ada Lovelace' },
        expires: '2026-12-31T00:00:00.000Z',
        revoked: false,
        url: 'https://app.example.com/v1/magic/link-1',
      },
      target: {
        url: 'https://test-site.example.com/preview/sub-1',
      },
    });
    expect(trackEvent).toHaveBeenCalledWith(
      TrackEvent.MAGIC_LINK_ACCESSED,
      expect.objectContaining({ format: 'json' }),
      { anonymous: false },
    );
  });

  it('returns created_by as null in JSON format when the creator user record is missing', async () => {
    findUniqueUser.mockResolvedValue(null);

    const result = (await loader(makeArgs({ query: 'format=json' }))) as {
      data: { link: { created_by: unknown } };
    };

    expect(result.data.link.created_by).toBeNull();
  });

  it('rethrows an HTTP Response thrown by the handler without overwriting it', async () => {
    const handlerError = new Response('Submission unavailable', { status: 410 });
    handlerHandle.mockRejectedValue(handlerError);

    const thrown = await loader(makeArgs()).catch((e: unknown) => e);

    expect(thrown).toBe(handlerError);
    expect(logAccess).not.toHaveBeenCalled();
  });

  it('logs an internal error and throws a generic 404 when the handler throws an unexpected error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    handlerHandle.mockRejectedValue(new Error('database connection dropped'));

    const thrown = await loader(makeArgs()).catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(Response);
    const res = thrown as Response;
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body).toMatchObject({ message: 'An error occurred while processing this link' });
    expect(JSON.stringify(body)).not.toContain('database connection dropped');
    expect(logAccess).toHaveBeenCalledWith('link-1', {
      ipAddress: undefined,
      userAgent: undefined,
      success: false,
      errorMessage: 'Internal error',
    });
    expect(trackEvent).toHaveBeenCalledWith(
      TrackEvent.MAGIC_LINK_ACCESS_FAILED,
      {
        linkId: 'link-1',
        linkType: 'SUBMISSION_PREVIEW',
        reason: 'Internal error',
      },
      { anonymous: true },
    );
  });

  it('throws a generic 404 without logging access when getMagicLink throws unexpectedly', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getMagicLink.mockRejectedValue(new Error('lookup timeout'));

    const thrown = await loader(makeArgs()).catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(Response);
    const res = thrown as Response;
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({
      message: 'An error occurred while processing this link',
    });
    expect(logAccess).not.toHaveBeenCalled();
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it('still returns the redirect when analytics tracking rejects', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    trackEvent.mockRejectedValue(new Error('analytics unavailable'));

    const result = await loader(makeArgs());

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(302);
    expect((result as Response).headers.get('Location')).toBe(
      'https://test-site.example.com/preview/sub-1',
    );
  });
});
