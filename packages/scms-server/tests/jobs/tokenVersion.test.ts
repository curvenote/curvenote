/* eslint-disable import/no-extraneous-dependencies */
/**
 * `Job.token_version`. The verifier's database lookup reads four columns; bumping the
 * version is one atomic increment, and it kills every job token minted at the old version.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';

const mockFindUnique = vi.fn();
const mockUpdate = vi.fn();

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    job: { findUnique: mockFindUnique, update: mockUpdate },
  })),
}));

import {
  bumpJobTokenVersion,
  dbJobTokenLookup,
} from '../../src/backend/jobs/profiles/tokenVersion.server.js';

beforeEach(() => {
  mockFindUnique.mockReset();
  mockUpdate.mockReset();
});

describe('dbJobTokenLookup', () => {
  test('dbJobTokenLookup selects id, job_type, status, token_version and the owner flags', async () => {
    const row = {
      id: 'job-1',
      job_type: 'CONVERTER_TASK',
      status: JobStatus.RUNNING,
      token_version: 3,
    };
    mockFindUnique.mockResolvedValue(row);
    expect(await dbJobTokenLookup().find('job-1')).toEqual(row);
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      select: {
        id: true,
        job_type: true,
        status: true,
        token_version: true,
        invoked_by: { select: { disabled: true, pending: true, ready_for_approval: true } },
      },
    });
  });

  test('returns null for no row', async () => {
    mockFindUnique.mockResolvedValue(null);
    expect(await dbJobTokenLookup().find('job-missing')).toBeNull();
  });
});

describe('bumpJobTokenVersion', () => {
  test('bumpJobTokenVersion uses { token_version: { increment: 1 } } and returns the new value', async () => {
    mockUpdate.mockResolvedValue({ token_version: 2 });
    expect(await bumpJobTokenVersion('job-1')).toBe(2);
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: { token_version: { increment: 1 } },
      select: { token_version: true },
    });
  });
});
