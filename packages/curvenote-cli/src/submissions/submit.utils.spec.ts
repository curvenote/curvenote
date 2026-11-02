import { describe, expect, test, vi } from 'vitest';
import type { SubmissionsListItemDTO } from '@curvenote/common';
import type { ISession } from '../session/types.js';
import { getSubmissionToUpdate } from './submit.utils.js';

const session = { log: { debug: vi.fn(), info: vi.fn() } } as unknown as ISession;

function submission(id: string, status: string) {
  return { id, status } as SubmissionsListItemDTO;
}

describe('getSubmissionToUpdate', () => {
  test('finds nothing to update when the only submission is an INCOMPLETE preview', async () => {
    expect(await getSubmissionToUpdate(session, [submission('s-1', 'INCOMPLETE')])).toBeUndefined();
  });

  test('picks the PENDING submission over an INCOMPLETE preview', async () => {
    const found = await getSubmissionToUpdate(session, [
      submission('s-preview', 'INCOMPLETE'),
      submission('s-pending', 'PENDING'),
    ]);
    expect(found?.id).toBe('s-pending');
  });
});
