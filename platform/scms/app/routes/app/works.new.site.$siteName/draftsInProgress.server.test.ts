/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';

vi.mock(
  '../works.$workId.site.$siteName.submission.$submissionVersionId/newWorkDraft.server',
  () => ({ draftForm: vi.fn() }),
);

import { draftInProgressRow, isUntouchedStart } from './draftsInProgress.server';

const form = { template: 'test-site-upload', version: 1 };
const start = {
  submissionVersionId: 'sv_started',
  workId: 'w_started',
  workVersionId: 'wv_started',
  workVersionDraft: true,
  workConfirmedVersions: 0,
  workTitle: null,
  dateCreated: '2026-11-20T09:00:00.000Z',
  dateModified: '2026-11-20T09:00:00.000Z',
  metadata: { checks: { enabled: [] } },
  draftMetadata: { form },
  stamp: form,
};
const manuscript = {
  files: { 'manuscript/fgfr.docx': { slot: 'manuscript', name: 'fgfr.docx' } },
};
const figures = {
  files: { 'figures/fig1.png': { slot: 'figures', name: 'fig1.png' } },
};
const draftForm = {
  id: 'test-site-upload',
  version: 1,
  title: 'Test site upload',
  steps: [
    { type: 'checks', title: 'Checks' },
    { type: 'preview', title: 'Preview & submit' },
  ],
} as unknown as ScmsCore.DraftForm;

describe('isUntouchedStart', () => {
  it('is a draft work with no manuscript and no answers yet', () => {
    expect(isUntouchedStart(start)).toBe(true);
  });

  it('is not once the manuscript is uploaded', () => {
    expect(isUntouchedStart({ ...start, metadata: manuscript })).toBe(false);
  });

  it('is not once files are in a slot other than the manuscript', () => {
    expect(isUntouchedStart({ ...start, metadata: figures })).toBe(false);
  });

  it('is not once a question is answered', () => {
    const answered = { form: { ...form, questions: { research: 'biological' } } };

    expect(isUntouchedStart({ ...start, draftMetadata: answered })).toBe(false);
  });

  it('is not on a confirmed work version, as a Submit To draft is', () => {
    expect(isUntouchedStart({ ...start, workVersionDraft: false })).toBe(false);
  });
});

describe('draftInProgressRow', () => {
  it('gives an untitled draft an empty title, which the resume dialog names by the day it started', () => {
    const row = draftInProgressRow({ siteName: 'test-site', draft: start, form: draftForm });

    expect(row.workTitle).toBe('');
  });

  it('says the step where the draft stopped and how many files it has', () => {
    const stopped = {
      ...start,
      metadata: manuscript,
      draftMetadata: { form: { ...form, resumeStep: { index: 1, version: 1 } } },
    };

    const row = draftInProgressRow({ siteName: 'test-site', draft: stopped, form: draftForm });

    expect(row).toMatchObject({
      path: '/app/works/w_started/site/test-site/submission/sv_started',
      stepTitle: 'Preview & submit',
      fileCount: 1,
    });
  });
});
