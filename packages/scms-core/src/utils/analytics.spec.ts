// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ user: null as unknown }));
vi.mock('../providers/MyUserProvider.js', () => ({ useMyUser: () => state.user }));

import { usePingEvent } from './analytics.js';
import { scopes } from '../scopes.js';

/**
 * `ignoreAdmin` drops an event for a holder of `app:analytics:exclude` (ADMIN holds it
 * in its explicit list), not for a role: the client reads the flat scope list, with no bypass.
 */
const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function ping(user: unknown, ignoreAdmin = true) {
  state.user = user;
  fetchMock.mockClear();
  await usePingEvent()('test-event', {}, { ignoreAdmin });
  return fetchMock.mock.calls.length;
}

describe('usePingEvent ignoreAdmin', () => {
  it('an admin holding app:analytics:exclude is left out', async () => {
    expect(
      await ping({
        system_role: 'ADMIN',
        scopes: [scopes.system.admin, scopes.app.analytics.exclude],
      }),
    ).toBe(0);
  });

  it('a holder of the scope is left out whatever its role', async () => {
    expect(await ping({ system_role: 'USER', scopes: [scopes.app.analytics.exclude] })).toBe(0);
  });

  it('a user without it is sent, and so is system:admin alone (no bypass on this check)', async () => {
    expect(await ping({ system_role: 'USER', scopes: [] })).toBe(1);
    expect(
      await ping({ system_role: 'ADMIN', scopes: [scopes.system.admin], admin_bypass: true }),
    ).toBe(1);
  });

  it('without ignoreAdmin every event is sent', async () => {
    expect(
      await ping({ system_role: 'ADMIN', scopes: [scopes.app.analytics.exclude] }, false),
    ).toBe(1);
  });
});
