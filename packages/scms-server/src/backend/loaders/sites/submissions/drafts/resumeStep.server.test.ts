// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetOwnedFormDraft = vi.fn();
const mockSaveDraftMetadata = vi.fn();

vi.mock('./access.server.js', () => ({
  getOwnedFormDraft: (...args: unknown[]) => mockGetOwnedFormDraft(...args),
  saveDraftMetadata: (...args: unknown[]) => mockSaveDraftMetadata(...args),
}));

import { saveResumeStep } from './resumeStep.server.js';

const ctx = { user: { id: 'u_wang' } } as never;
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
    mockSaveDraftMetadata.mockResolvedValue({ ok: true });
  });

  it('saves the step beside the answers the draft holds when it writes', async () => {
    expect(await saveResumeStep(ctx, 'sv_81c2', { index: 2, version: 1 })).toEqual({ ok: true });
    expect(mockGetOwnedFormDraft).toHaveBeenCalledWith(ctx, 'sv_81c2');
    const [draft, change] = mockSaveDraftMetadata.mock.calls[0];
    expect(draft).toBe(draftAfterQuestions);
    const files = { certified: true, files: {} };
    const savedMeanwhile = { form: { template: 'test-form', version: 1, questions, files } };
    expect(change.metadata(savedMeanwhile)).toEqual({
      form: {
        template: 'test-form',
        version: 1,
        questions,
        files,
        resumeStep: { index: 2, version: 1, furthest: 2 },
      },
    });
  });

  it('keeps the furthest step the draft reached when it saves an earlier one', async () => {
    await saveResumeStep(ctx, 'sv_81c2', { index: 1, version: 1 });
    const [, change] = mockSaveDraftMetadata.mock.calls[0];
    const reachedStepFour = {
      form: { template: 'test-form', version: 1, resumeStep: { index: 3, version: 1 } },
    };
    expect(change.metadata(reachedStepFour).form.resumeStep).toEqual({
      index: 1,
      version: 1,
      furthest: 3,
    });
  });
});
