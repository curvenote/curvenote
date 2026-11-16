// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { fetchFailureName } from './fetchFailure.js';

describe('fetchFailureName', () => {
  it("adds the cause's system code, never the cause's message with the host and port", () => {
    const cause = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:443'), {
      code: 'ECONNREFUSED',
    });
    expect(fetchFailureName(new TypeError('fetch failed', { cause }))).toBe(
      'TypeError (ECONNREFUSED)',
    );
  });

  it('gives the name alone when there is no system code', () => {
    const timeout = Object.assign(new Error('aborted'), { name: 'TimeoutError' });
    expect(fetchFailureName(timeout)).toBe('TimeoutError');
  });

  it('ignores a code that is not a system code, which could carry anything', () => {
    const cause = { code: 'https://user:pw@host' };
    expect(fetchFailureName(new TypeError('fetch failed', { cause }))).toBe('TypeError');
  });

  it('names a thrown non-error a network error', () => {
    expect(fetchFailureName('boom')).toBe('network error');
  });
});
