import { describe, test, expect, beforeAll } from 'vitest';
import { expectStatus, getToken, users } from './helpers';

describe('works.post', () => {
  let headers: Record<string, string> = {};
  beforeAll(async () => {
    headers = {
      Authorization: `Bearer ${await getToken(users.support)}`,
      'content-type': 'application/json',
    };
  });
  test('POST /works - 401', async () => {
    await expectStatus(401, 'works', {
      method: 'POST',
      headers: { Authorization: `Bearer qwerty123456`, 'content-type': 'application/json' },
      body: JSON.stringify({ any: 'thing' }),
    });
  });
  test('POST /works - bad request - no title and no cdn', async () => {
    const resp = await expectStatus(400, 'works', {
      method: 'POST',
      headers,
      body: JSON.stringify({ any: 'thing' }),
    });
    expect(resp.statusText).toContain('title is required when cdn/cdn_key are not provided');
  });
  test('POST /works - bad request - cdn without cdn_key', async () => {
    const resp = await expectStatus(400, 'works', {
      method: 'POST',
      headers,
      body: JSON.stringify({ cdn: 'https://cdn.curvenote.com' }),
    });
    expect(resp.statusText).toContain('cdn and cdn_key must be provided together');
  });
  test('POST /works - create a work from a title', async () => {
    const resp = await expectStatus(201, 'works', {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'An e2e work' }),
    });
    expect(await resp.json()).toMatchObject({ id: expect.any(String) });
  });
});
