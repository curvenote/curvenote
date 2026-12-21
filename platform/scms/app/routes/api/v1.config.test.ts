/* eslint-disable import/no-extraneous-dependencies */
/**
 * `/v1/config` applies the same inactive-account policy as the secured API context:
 * a disabled, pending or awaiting-approval account gets the same 401 as a signed-out caller.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeUser, routeCtx } from '@curvenote/scms-server/testing';

const withContext = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...(actual as object),
    withContext: (...args: unknown[]) => withContext(...args),
  };
});

const { loader } = await import('./v1.config');

function createRequest(): Request {
  return new Request('http://localhost/v1/config', { method: 'GET' });
}

const INACTIVE: [string, Record<string, boolean>][] = [
  ['disabled', { disabled: true }],
  ['pending', { pending: true }],
  ['waiting for approval', { ready_for_approval: true }],
];

describe('GET /v1/config loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the CLI config for an active user', async () => {
    withContext.mockResolvedValue(
      routeCtx({
        user: makeUser({ id: 'user-1' }),
        curvenote: true,
        request: createRequest(),
        config: {
          api: {
            knownBucketInfoMap: {
              prv: { cdn: 'https://prv.example.com' },
              tmp: { cdn: 'https://tmp.example.com' },
              pub: { cdn: 'https://pub.example.com' },
              cdn: { cdn: 'https://cdn.example.com' },
            },
          },
        },
      }),
    );

    const response = await loader({ request: createRequest() } as never);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.minClientVersion).toBeTruthy();
  });

  it.each(INACTIVE)('a %s user gets 401', async (_, flags) => {
    withContext.mockResolvedValue(
      routeCtx({
        user: makeUser({ id: 'user-1', ...flags }),
        curvenote: true,
        request: createRequest(),
      }),
    );

    const response = await loader({ request: createRequest() } as never);

    expect(response.status).toBe(401);
  });
});
