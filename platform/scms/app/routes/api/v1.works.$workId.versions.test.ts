/* eslint-disable import/no-extraneous-dependencies */
/**
 * Unit tests for `POST /v1/works/:workId/versions`.
 *
 * Covers loader 405, context error propagation, method/auth/workId/existence
 * guards, body-size enforcement and principal selection (`user` vs `job`),
 * `CreateWorkPostBodySchema` validation, `?submission=` forwarding, 201 JSON
 * responses, and downstream error propagation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const withAPISecureContext = vi.fn();
const checkWorkExists = vi.fn();
const versionsCreate = vi.fn();
const readLimitedJsonBodySpy = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  readLimitedJsonBodySpy.mockImplementation((...args: unknown[]) =>
    actual.readLimitedJsonBody(...args),
  );
  return {
    ...actual,
    withAPISecureContext: (...args: unknown[]) => withAPISecureContext(...args),
    checkWorkExists: (...args: unknown[]) => checkWorkExists(...args),
    readLimitedJsonBody: (...args: unknown[]) => readLimitedJsonBodySpy(...args),
    works: {
      ...actual.works,
      versions: {
        ...actual.works.versions,
        create: (...args: unknown[]) => versionsCreate(...args),
      },
    },
  };
});

const { loader, action } = await import('./v1.works.$workId.versions');

const WORK_ID = 'work-123';
const CDN_URL = 'https://cdn.example.com/';
const CDN_KEY = '0190c3a4-0000-7000-8000-000000000001';
const SAMPLE_DTO = {
  id: 'wv-1',
  work_id: WORK_ID,
  title: 'Example Work Version',
};

function makeCtx(options: { user?: { id: string } | null; handshake?: boolean } = {}) {
  const user = 'user' in options ? options.user : { id: 'user-1' };
  const handshake = options.handshake ?? false;
  return {
    $config: {},
    user,
    authorized: { curvenote: !handshake, handshake },
  };
}

function makeArgs(
  options: {
    method?: string;
    workId?: string;
    query?: string;
    body?: Record<string, unknown>;
  } = {},
) {
  const method = options.method ?? 'POST';
  const workId = 'workId' in options ? options.workId : WORK_ID;
  const query = options.query ?? '';
  const hasBody = method !== 'GET' && method !== 'HEAD';
  return {
    request: new Request(`http://localhost/v1/works/${workId ?? ''}/versions${query}`, {
      method,
      ...(hasBody
        ? {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(options.body ?? { title: 'Version 2' }),
          }
        : {}),
    }),
    params: workId !== undefined ? { workId } : {},
    context: {},
  } as never;
}

async function catchResponse(promise: Promise<unknown>): Promise<Response> {
  try {
    await promise;
  } catch (thrown) {
    expect(thrown).toBeInstanceOf(Response);
    return thrown as Response;
  }
  throw new Error('Expected promise to reject with a Response');
}

describe('v1.works.$workId.versions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withAPISecureContext.mockResolvedValue(makeCtx());
    checkWorkExists.mockResolvedValue(true);
    versionsCreate.mockResolvedValue(SAMPLE_DTO);
  });

  it('loader rejects GET with 405 Method Not Allowed', async () => {
    const res = await catchResponse(loader());
    expect(res.status).toBe(405);
  });

  it('propagates errors from withAPISecureContext without checking work existence', async () => {
    withAPISecureContext.mockRejectedValue(
      new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' }),
    );
    const args = makeArgs();

    const res = await catchResponse(action(args));
    expect(res.status).toBe(401);
    expect(withAPISecureContext).toHaveBeenCalledWith(args);
    expect(checkWorkExists).not.toHaveBeenCalled();
    expect(versionsCreate).not.toHaveBeenCalled();
  });

  it.each(['PUT', 'PATCH', 'DELETE'])(
    'rejects %s requests with 404 without checking work existence',
    async (method) => {
      const res = await catchResponse(action(makeArgs({ method })));
      expect(res.status).toBe(404);
      expect(checkWorkExists).not.toHaveBeenCalled();
      expect(readLimitedJsonBodySpy).not.toHaveBeenCalled();
      expect(versionsCreate).not.toHaveBeenCalled();
    },
  );

  it('rejects POST with 401 when ctx.user is missing', async () => {
    withAPISecureContext.mockResolvedValue(makeCtx({ user: null }));

    const res = await catchResponse(action(makeArgs()));
    expect(res.status).toBe(401);
    expect(checkWorkExists).not.toHaveBeenCalled();
    expect(versionsCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['empty string', ''],
    ['undefined', undefined],
  ])('rejects POST with 400 when workId param is %s', async (_label, workId) => {
    const res = await catchResponse(action(makeArgs({ workId })));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('workId is required');
    expect(checkWorkExists).not.toHaveBeenCalled();
    expect(versionsCreate).not.toHaveBeenCalled();
  });

  it('rejects POST with 404 when the work does not exist before reading the body', async () => {
    checkWorkExists.mockResolvedValue(false);

    const res = await catchResponse(action(makeArgs()));
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('work not found');
    expect(checkWorkExists).toHaveBeenCalledWith(WORK_ID);
    expect(readLimitedJsonBodySpy).not.toHaveBeenCalled();
    expect(versionsCreate).not.toHaveBeenCalled();
  });

  it('rejects bodies exceeding maxBytes.createWork with 413 before creating a version', async () => {
    const res = await catchResponse(
      action(
        makeArgs({
          body: {
            title: 'Oversized version',
            authors: ['a'.repeat(4 * 1024 * 1024)],
          },
        }),
      ),
    );
    expect(res.status).toBe(413);
    expect(versionsCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['user', 'regular user token', false],
    ['job', 'job handshake token', true],
  ])(
    'passes principal "%s" to readLimitedJsonBody for a %s',
    async (expectedPrincipal, _label, handshake) => {
      const ctx = makeCtx({ handshake });
      withAPISecureContext.mockResolvedValue(ctx);

      const response = await action(makeArgs({ body: { title: 'Version 2' } }));
      expect(response.status).toBe(201);
      expect(readLimitedJsonBodySpy).toHaveBeenCalledWith(
        expect.any(Request),
        expect.objectContaining({
          methods: ['POST'],
          group: 'createWork',
          config: ctx.$config,
          principal: expectedPrincipal,
          enforce: true,
        }),
      );
    },
  );

  it.each<[string, Record<string, unknown>]>([
    ['cdn provided without cdn_key', { cdn: CDN_URL, title: 'Missing key' }],
    ['cdn_key provided without cdn', { cdn_key: CDN_KEY, title: 'Missing cdn' }],
    ['neither cdn/cdn_key nor title provided', { description: 'No title or CDN' }],
  ])(
    'rejects invalid payload (%s) with 400 without calling works.versions.create',
    async (_label, body) => {
      const res = await catchResponse(action(makeArgs({ body })));
      expect(res.status).toBe(400);
      expect(versionsCreate).not.toHaveBeenCalled();
    },
  );

  it('creates a version from a CDN pair and metadata and returns 201 JSON', async () => {
    const ctx = makeCtx();
    withAPISecureContext.mockResolvedValue(ctx);

    const response = await action(
      makeArgs({
        body: {
          cdn: CDN_URL,
          cdn_key: CDN_KEY,
          title: 'Version 2',
          contains: ['myst'],
        },
      }),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(SAMPLE_DTO);
    expect(versionsCreate).toHaveBeenCalledWith(
      ctx,
      WORK_ID,
      {
        cdn: CDN_URL,
        cdn_key: CDN_KEY,
        title: 'Version 2',
        contains: ['myst'],
      },
      undefined,
    );
  });

  it('forwards the optional submission query param to works.versions.create', async () => {
    const ctx = makeCtx();
    withAPISecureContext.mockResolvedValue(ctx);

    const response = await action(
      makeArgs({
        query: '?submission=sub-42',
        body: { title: 'Submitted version' },
      }),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(SAMPLE_DTO);
    expect(versionsCreate).toHaveBeenCalledWith(
      ctx,
      WORK_ID,
      { cdn: undefined, cdn_key: undefined, title: 'Submitted version' },
      'sub-42',
    );
  });

  it('propagates errors thrown by works.versions.create', async () => {
    const forbidden = new Response('Forbidden', { status: 403, statusText: 'Forbidden' });
    versionsCreate.mockRejectedValue(forbidden);

    const thrown = await action(makeArgs({ body: { title: 'Version 2' } })).catch(
      (err: unknown) => err,
    );
    expect(thrown).toBe(forbidden);
  });
});
