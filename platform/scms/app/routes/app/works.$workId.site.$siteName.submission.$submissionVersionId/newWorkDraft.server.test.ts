/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';

const { getFormTemplate, handleWorkVersionEdit, userHasScope } = vi.hoisted(() => ({
  getFormTemplate: vi.fn(),
  handleWorkVersionEdit: vi.fn(),
  userHasScope: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({ SecureContext: class {}, userHasScope }));
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return { ...actual, getFormTemplate };
});
vi.mock('../works.$workId.upload.$workVersionId/workVersionEdit.server', () => ({
  handleWorkVersionEdit,
}));
vi.mock('../../../extensions/client', () => ({ extensions: [] }));

import { draftForm, handleUploadEdit } from './newWorkDraft.server';

const filesStep = {
  type: 'files' as const,
  title: 'Files',
  certification: 'I confirm these are the files to send.',
  slots: [
    { slot: 'manuscript', label: 'Manuscript', optional: false, multiple: false },
    { slot: 'figures', label: 'Figures' },
  ],
};
const template: ScmsCore.FormTemplate = {
  id: 'test-site-upload',
  version: 1,
  title: 'Test site upload',
  steps: [filesStep, { type: 'checks', title: 'Checks' }, { type: 'preview', title: 'Preview' }],
};
const ctx = { user: { id: 'u_wang' }, $config: {} } as never;

function formDraft(workVersionDraft: boolean) {
  return {
    workId: 'w_4f2a',
    work_version_id: 'wv_7d31',
    stamp: { template: 'test-site-upload' },
    workVersionDraft,
  } as never;
}

function posted(intent: string) {
  const form = new FormData();
  form.set('intent', intent);
  return form;
}

type Refusal = { data: { error: { message: string } }; init: { status: number } };

beforeEach(() => {
  getFormTemplate.mockReset();
  getFormTemplate.mockReturnValue(template);
  handleWorkVersionEdit.mockReset();
  handleWorkVersionEdit.mockResolvedValue({ ok: true });
  userHasScope.mockReset();
  userHasScope.mockReturnValue(true);
});

describe('draftForm', () => {
  it('starts a draft for a new work with Upload manuscript', () => {
    expect(draftForm(ctx, formDraft(true))?.steps[0].type).toBe('upload');
  });

  it('keeps the steps of the form for a draft on a confirmed work version', () => {
    expect(draftForm(ctx, formDraft(false))?.steps).toEqual(template.steps);
  });

  it("keeps a form's steps when it has no Files step to start an upload from", () => {
    const withoutFiles = { ...template, steps: template.steps.slice(1) };
    getFormTemplate.mockReturnValue(withoutFiles);
    expect(draftForm(ctx, formDraft(true))?.steps).toEqual(withoutFiles.steps);
  });
});

describe('handleUploadEdit', () => {
  it("sends a new work's file edits to the upload page's handler with the Files step's slots and other files", async () => {
    const form = posted('stage');
    const response = await handleUploadEdit(ctx, formDraft(true), form);
    expect(handleWorkVersionEdit).toHaveBeenCalledWith(
      expect.anything(),
      {
        workId: 'w_4f2a',
        workVersionId: 'wv_7d31',
        uploadConfig: {
          manuscript: expect.objectContaining({ slot: 'manuscript', optional: false }),
          figures: expect.objectContaining({ slot: 'figures', optional: true, multiple: true }),
          other: expect.objectContaining({ slot: 'other', optional: true, multiple: true }),
        },
      },
      form,
    );
    expect(response).toEqual({ ok: true });
  });

  it.each(['stage', 'clear-extracted-metadata'])(
    'refuses %s on a draft for a confirmed work version',
    async (intent) => {
      const response = (await handleUploadEdit(ctx, formDraft(false), posted(intent))) as Refusal;
      expect(response.init.status).toBe(403);
      expect(response.data.error.message).toBe(
        "This work's files can't change from its submission",
      );
      expect(handleWorkVersionEdit).not.toHaveBeenCalled();
    },
  );

  it('asks for a reload when the form has no Files step to upload into', async () => {
    getFormTemplate.mockReturnValue({ ...template, steps: template.steps.slice(1) });
    const response = (await handleUploadEdit(ctx, formDraft(true), posted('stage'))) as Refusal;
    expect(response.init.status).toBe(400);
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
  });

  it('refuses an owner who cannot upload works', async () => {
    userHasScope.mockReturnValue(false);
    const response = (await handleUploadEdit(ctx, formDraft(true), posted('stage'))) as Refusal;
    expect(userHasScope).toHaveBeenCalledWith(expect.anything(), 'app:works:upload');
    expect(response.init.status).toBe(403);
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
  });
});
