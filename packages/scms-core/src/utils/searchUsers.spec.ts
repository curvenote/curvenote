// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, test, vi } from 'vitest';
import { searchUserOptions, searchUsers } from './searchUsers.js';

const pablo = { id: 'u-pablo', display_name: 'Pablo Ruiz', email: 'pablo@example.org' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('searchUsers', () => {
  test('posts the query to the user search and returns its results', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ searchResults: [pablo] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(searchUsers('pablo')).resolves.toEqual([pablo]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/app/search/users');
    expect((init.body as FormData).get('query')).toBe('pablo');
  });

  test('a query under three characters returns nothing without a request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(searchUsers('pa')).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('a failed request returns nothing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    await expect(searchUsers('pablo')).resolves.toEqual([]);
  });

  test('a request that never reaches the server returns nothing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(searchUsers('pablo')).resolves.toEqual([]);
  });
});

describe('searchUserOptions', () => {
  test('offers each result by name, with the email underneath', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ searchResults: [pablo] })));
    await expect(searchUserOptions('pablo')).resolves.toEqual([
      { value: 'u-pablo', label: 'Pablo Ruiz', description: 'pablo@example.org' },
    ]);
  });

  test('someone without a display name is labeled by their email', async () => {
    const nameless = { id: 'u-maria', display_name: null, email: 'maria@example.org' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ searchResults: [nameless] })));
    await expect(searchUserOptions('maria')).resolves.toEqual([
      { value: 'u-maria', label: 'maria@example.org', description: 'maria@example.org' },
    ]);
  });
});
