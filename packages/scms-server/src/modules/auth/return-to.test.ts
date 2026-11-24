// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { safeReturnTo } from './return-to.js';

describe('safeReturnTo', () => {
  it.each([
    ['/app', '/app'],
    ['/app/works/123?tab=files#top', '/app/works/123?tab=files#top'],
    [
      '/oauth/authorize?client_id=x&redirect_uri=http%3A%2F%2F127.0.0.1',
      '/oauth/authorize?client_id=x&redirect_uri=http%3A%2F%2F127.0.0.1',
    ],
  ])('keeps a path on our own site: %s', (input, expected) => {
    expect(safeReturnTo(input)).toBe(expected);
  });

  it.each([
    'https://evil.example/app',
    '//evil.example/app',
    '/a/..//evil.example',
    '/\\evil.example/app',
    '\\\\evil.example',
    'javascript:alert(1)',
    'app',
    '',
    undefined,
    null,
    42,
  ])('refuses anything else: %s', (input) => {
    expect(safeReturnTo(input)).toBeNull();
  });
});
