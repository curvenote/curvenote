/**
 * `grantsFromDetails` is exported, so it checks its own input. A
 * detail that fails the shape check, such as one typed `__proto__` or `constructor`, gives no grant.
 */
import { describe, expect, it } from 'vitest';
import type { AuthorizationDetail } from '@curvenote/scms-core/server';
import { grantsFromDetails } from '../../src/backend/machine-tokens/index.js';

describe('grantsFromDetails', () => {
  it('info: a detail typed __proto__ or constructor gives no grant', () => {
    const hostile = [
      { type: '__proto__', id: 'x', actions: ['toString', 'hasOwnProperty'] },
      { type: 'constructor', id: 'x', actions: ['name'] },
      { type: 'toString', id: 'x', actions: ['call'] },
    ] as unknown as AuthorizationDetail[];
    expect(grantsFromDetails(hostile)).toEqual([]);
  });

  it('info: a detail of a known type without its fields gives no grant', () => {
    const malformed = [
      { type: 'job', actions: ['update'] },
      { type: 'upload', cdn: 'c', key_prefix: 'a/../b/', actions: ['stage'] },
      { type: 'job', id: 'job-1', actions: 'update' },
    ] as unknown as AuthorizationDetail[];
    expect(grantsFromDetails(malformed)).toEqual([]);
  });

  it('a valid detail still gives one grant per known action', () => {
    expect(
      grantsFromDetails([{ type: 'job', id: 'job-1', actions: ['update', 'unknown'] }]),
    ).toEqual([{ scope: 'job:update', resource: { kind: 'job', id: 'job-1' }, via: 'token' }]);
  });
});
