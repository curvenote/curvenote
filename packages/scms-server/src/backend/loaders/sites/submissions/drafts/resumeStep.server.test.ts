// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetPrismaClient = vi.fn();
const mockGetOwnedFormDraft = vi.fn();
const mockDbUpdateDraftVersion = vi.fn();

vi.mock('../../../../prisma.server.js', () => ({
  getPrismaClient: () => mockGetPrismaClient(),
}));

vi.mock('./access.server.js', () => ({
  getOwnedFormDraft: (...args: unknown[]) => mockGetOwnedFormDraft(...args),
  dbUpdateDraftVersion: (...args: unknown[]) => mockDbUpdateDraftVersion(...args),
}));

import { saveResumeStep } from './resumeStep.server.js';

const ctx = { user: { id: 'u_wang' } } as never;
const tx = {};
const questions = { research: 'lab' };
const draftAfterQuestions = {
  id: 'sv_81c2',
  work_version_id: 'wv_7d31',
  metadata: { form: { template: 'test-form', version: 1, questions } },
};

describe('saveResumeStep', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOwnedFormDraft.mockResolvedValue(draftAfterQuestions);
    mockGetPrismaClient.mockResolvedValue({
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    });
  });

  it('saves the step beside the answers the draft holds now', async () => {
    await saveResumeStep(ctx, 'sv_81c2', { index: 2, version: 1 });
    expect(mockGetOwnedFormDraft).toHaveBeenCalledWith(ctx, 'sv_81c2');
    expect(mockDbUpdateDraftVersion).toHaveBeenCalledWith(tx, draftAfterQuestions, {
      metadata: {
        form: {
          template: 'test-form',
          version: 1,
          questions,
          resumeStep: { index: 2, version: 1 },
        },
      },
    });
  });
});
