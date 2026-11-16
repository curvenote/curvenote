// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@curvenote/scms-db';
import type { UserDBO } from '../../../db.types.js';

vi.mock('../../../prisma.server.js', () => ({
  getPrismaClient: async () => ({ workVersion: { findUnique: async () => null } }),
}));

import { dbCreateNewSubmission } from './create.server.js';

function transactionWithWorkVersion(workVersionId: string, workId: string) {
  const submissionVersionCreate = vi.fn(async ({ data }) => ({
    id: data.id,
    status: data.status,
    submission: { id: data.submission.create.id },
  }));
  const tx = {
    workVersion: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (where.id !== workVersionId) {
          return null;
        }
        return { work_id: workId };
      },
    },
    submissionVersion: { create: submissionVersionCreate },
    activity: { create: async () => ({ id: 'activity-1' }) },
  } as unknown as Prisma.TransactionClient;
  return { tx, submissionVersionCreate };
}

describe('dbCreateNewSubmission', () => {
  it('connects the work of a work version created in the same transaction', async () => {
    const { tx, submissionVersionCreate } = transactionWithWorkVersion('wv-1', 'work-1');

    await dbCreateNewSubmission(
      { id: 'user-1' } as UserDBO,
      'test-site',
      'wv-1',
      'kind-preprint',
      'DRAFT',
      undefined,
      'collection-preprints',
      undefined,
      undefined,
      tx,
    );

    const { data } = submissionVersionCreate.mock.calls[0][0];
    expect(data.submission.create.work).toEqual({ connect: { id: 'work-1' } });
  });
});
