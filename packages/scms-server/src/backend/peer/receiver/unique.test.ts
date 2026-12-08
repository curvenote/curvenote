// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { Prisma } from '@curvenote/scms-db';
import { uniqueConstraintOf } from './unique.js';

function violation(meta: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta,
  });
}

describe('uniqueConstraintOf', () => {
  test('a driver adapter violation names its index', () => {
    const error = violation({
      driverAdapterError: {
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: 'PeerReceivedVersion_idempotency_key_key' },
        },
      },
    });
    expect(uniqueConstraintOf(error)).toBe('PeerReceivedVersion_idempotency_key_key');
  });

  test('a violation reporting its fields names them', () => {
    const error = violation({
      driverAdapterError: { cause: { constraint: { fields: ['a', 'b'] } } },
    });
    expect(uniqueConstraintOf(error)).toBe('a, b');
  });

  test('a violation with a target names it', () => {
    expect(uniqueConstraintOf(violation({ target: ['peer_origin', 'a_ref'] }))).toBe(
      'peer_origin, a_ref',
    );
  });

  test('an error that is not a unique violation names nothing', () => {
    expect(uniqueConstraintOf(new Error('boom'))).toBeNull();
  });
});
