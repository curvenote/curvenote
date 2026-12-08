// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock('../../app-config.server.js', () => ({
  getConfig: async () => ({ api: { url: 'https://scms.example' } }),
}));
vi.mock('../../modules/auth/auth.server.js', () => ({ authenticatorFactory: async () => ({}) }));
vi.mock('../../session.server.js', () => ({
  sessionStorageFactory: async () => ({ getSession }),
}));

const { peerRouteContext } = await import('./routeContext.server.js');

describe('peerRouteContext', () => {
  test('reads neither the session cookie nor the bearer, so the request has no user', async () => {
    const request = new Request('https://scms.example/v1/peer/submission-sender/webhook', {
      method: 'POST',
      headers: { Cookie: '__session=abc', Authorization: 'Bearer some.user.token' },
    });
    const ctx = await peerRouteContext(request);
    expect(ctx.request).toBe(request);
    expect(ctx.user).toBeUndefined();
    expect(ctx.$config.api.url).toBe('https://scms.example');
    expect(getSession).not.toHaveBeenCalled();
  });
});
