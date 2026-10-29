import { userLabel } from './userLabel.js';

export type UserSearchResult = { id: string; display_name: string | null; email: string | null };

const MIN_QUERY_LENGTH = 3;

/** Users matching `query` from `/app/search/users`; `[]` for a short query or a failed request. */
export async function searchUsers(query: string): Promise<UserSearchResult[]> {
  if (query.length < MIN_QUERY_LENGTH) {
    return [];
  }
  const body = new FormData();
  body.append('query', query);
  const response = await fetch('/app/search/users', {
    method: 'POST',
    body,
    headers: { Accept: 'application/json' },
  }).catch(() => null);
  if (!response?.ok) {
    return [];
  }
  const { searchResults } = (await response.json()) as { searchResults?: UserSearchResult[] };
  return searchResults ?? [];
}

export type UserSearchOption = { value: string; label: string; description?: string };

/** `searchUsers` as combo box options: the person's label, with their email underneath. */
export async function searchUserOptions(query: string): Promise<UserSearchOption[]> {
  const users = await searchUsers(query);
  return users.map((user) => ({
    value: user.id,
    label: userLabel(user),
    description: user.email ?? undefined,
  }));
}
