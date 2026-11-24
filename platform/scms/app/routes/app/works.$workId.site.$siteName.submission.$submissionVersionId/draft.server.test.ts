/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';

const {
  saveWorkFields,
  answerAuthorLookup,
  dbGetFormDraft,
  getFormTemplate,
  handleWorkVersionEdit,
  dbGetDraftWorkVersion,
  confirmWorkVersion,
  loadWorkUploadDetails,
  findWorkByVersion,
  submit,
  saveResumeStep,
} = vi.hoisted(() => ({
  saveWorkFields: vi.fn(),
  answerAuthorLookup: vi.fn(),
  dbGetFormDraft: vi.fn(),
  getFormTemplate: vi.fn(),
  handleWorkVersionEdit: vi.fn(),
  dbGetDraftWorkVersion: vi.fn(),
  confirmWorkVersion: vi.fn(),
  loadWorkUploadDetails: vi.fn(),
  findWorkByVersion: vi.fn(),
  submit: vi.fn(),
  saveResumeStep: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({
  SiteContextWithUser: class {
    site: unknown;
    constructor(_ctx: unknown, site: unknown) {
      this.site = site;
    }
  },
  SecureContext: class {},
  safeWorkVersionJsonUpdate: vi.fn(),
  userHasScope: () => true,
  getPrimaryDomain: () => ({ hostname: 'test-site.curve.space' }),
  isAuthorLookupIntent: (intent: unknown) => intent === 'search-ror',
  answerAuthorLookup,
  findWorkByVersion,
  sites: {
    dbGetSite: vi.fn(async () => ({
      id: 'site_test',
      name: 'test-site',
      title: 'Test Site',
      description: 'Preprint server for the biological sciences',
      metadata: { logo: 'test-site.svg' },
      submissionKinds: [],
      domains: [],
    })),
    submissions: {
      drafts: {
        dbGetFormDraft,
        getOwnedFormDraft: vi.fn(async () => dbGetFormDraft()),
        dbGetDraftWorkVersion,
        userCanChangeDraft: vi.fn(async () => true),
        saveWorkFields,
        submit,
        saveResumeStep,
        dbGetCategorizeData: vi.fn(async () => ({ collections: [], siteKinds: [] })),
        dbGetDraftWorkFiles: vi.fn(async () => []),
      },
    },
  },
}));
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return { ...actual, getFormTemplate };
});
vi.mock(
  '../works.$workId.upload.$workVersionId/workVersionEdit.server',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    handleWorkVersionEdit,
  }),
);
vi.mock('../works.$workId.upload.$workVersionId/confirmWorkVersion.server', () => ({
  confirmWorkVersion,
}));
vi.mock('../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server', () => ({
  loadWorkUploadDetails,
}));
vi.mock('../../../extensions/client', () => ({ extensions: [] }));
vi.mock('../../../extensions/server', () => ({ extensions: [] }));

import { CHECKS_FIELD, stepAfterConfirm, withNewWorkSteps } from '@curvenote/scms-core';
import { draftAction, loadDraft } from './draft.server';
import { draftHref } from './draftHref';

const params = { workId: 'w_4f2a', siteName: 'test-site', submissionVersionId: 'sv_81c2' };
const ctx = { user: { id: 'u_wang' }, $config: {} } as never;
const checksTemplate = {
  version: 1,
  title: 'Submit to Test Site',
  steps: [
    { type: 'checks', title: 'Checks', licenses: [{ id: 'CC-BY-4.0', label: 'CC BY 4.0' }] },
    { type: 'preview', title: 'Preview' },
  ],
};
const newWorkTemplate = {
  id: 'test-form',
  version: 1,
  title: 'Submit to Test Site',
  steps: [
    {
      type: 'files',
      title: 'Files',
      certification: 'I confirm these are the files to send.',
      slots: [{ slot: 'manuscript', label: 'Manuscript' }],
    },
    { type: 'preview', title: 'Preview' },
  ],
};

function formDraft(workVersionDraft: boolean) {
  return {
    workId: 'w_4f2a',
    work_version_id: 'wv_7d31',
    stamp: { template: 'test-form' },
    workVersionDraft,
    submission: { collection_id: null, kind_id: null },
    revision: false,
    metadata: {},
  };
}

beforeEach(() => {
  dbGetFormDraft.mockReset();
  dbGetFormDraft.mockResolvedValue(formDraft(false));
  getFormTemplate.mockReset();
  getFormTemplate.mockReturnValue(checksTemplate);
  handleWorkVersionEdit.mockReset();
  handleWorkVersionEdit.mockResolvedValue({ ok: true });
  confirmWorkVersion.mockReset();
  confirmWorkVersion.mockResolvedValue({ ok: true, dispatchedChecks: [] });
  loadWorkUploadDetails.mockReset();
  findWorkByVersion.mockReset();
  findWorkByVersion.mockResolvedValue({ id: 'w_4f2a', version_id: 'wv_7d31' });
  saveResumeStep.mockReset();
  saveResumeStep.mockResolvedValue({ ok: true });
  submit.mockReset();
});

function post(search: string, entries: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(entries)) {
    form.set(name, value);
  }
  return draftAction(ctx, params, new URLSearchParams(search), form);
}

describe('draftAction on the Checks step', () => {
  beforeEach(() => {
    saveWorkFields.mockReset();
    saveWorkFields.mockResolvedValue({ ok: true });
  });

  it('saves the filled fields and stays on the step', async () => {
    const response = await post('step=1', {
      intent: 'save',
      [CHECKS_FIELD.license]: 'CC-BY-4.0',
    });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { license: 'CC-BY-4.0' },
    });
    expect((response as Response).headers.get('Location')).toBe(
      '/app/works/w_4f2a/site/test-site/submission/sv_81c2?step=1',
    );
  });

  it("saves the step's statement for a ticked none box", async () => {
    getFormTemplate.mockReturnValue({
      ...checksTemplate,
      steps: [{ type: 'checks', title: 'Checks', noFunding: 'Unfunded.' }, checksTemplate.steps[1]],
    });
    await post('step=1', { intent: 'save', [CHECKS_FIELD.noFunding]: 'on' });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { funding: 'Unfunded.' },
    });
  });

  it('refuses an award without its funder on the Checks step', async () => {
    const response = await post('step=1', {
      intent: 'next',
      [CHECKS_FIELD.funder]: '',
      [CHECKS_FIELD.award]: 'R01-GM123456',
    });
    expect(response).toEqual({ error: 'Add the funder of award R01-GM123456' });
    expect(saveWorkFields).not.toHaveBeenCalled();
  });

  it("saves the author editor's value posted with the step together with the filled fields", async () => {
    const authorMetadata = { authors: [], affiliations: [] };
    await post('step=1', {
      intent: 'next',
      [CHECKS_FIELD.phone]: '+1 617 555 0100',
      authorMetadata: JSON.stringify(authorMetadata),
    });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { phone: '+1 617 555 0100', authorMetadata },
    });
  });

  it("saves the author editor's payload without needing a step in the address", async () => {
    const authorMetadata = { authors: [], affiliations: [] };
    const response = await post('', {
      intent: 'update-author-metadata',
      authorMetadata: JSON.stringify(authorMetadata),
    });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { authorMetadata },
    });
    expect(response).toEqual({ ok: true });
  });

  it("answers the author editor's lookups without needing a step in the address", async () => {
    answerAuthorLookup.mockResolvedValue({ results: [] });
    const response = await post('', { intent: 'search-ror', q: 'Harvard' });
    expect(answerAuthorLookup).toHaveBeenCalledWith('search-ror', expect.any(FormData));
    expect(response).toEqual({ results: [] });
    expect(saveWorkFields).not.toHaveBeenCalled();
  });

  it('answers the author editor with an error message it can show', async () => {
    const response = await post('', { intent: 'update-author-metadata', authorMetadata: '{' });
    expect(response).toEqual({ error: { message: 'Reload the page and try again' } });
    expect(saveWorkFields).not.toHaveBeenCalled();
  });
});

describe('loadDraft', () => {
  it('starts the form with Upload manuscript for a new work', async () => {
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.template.steps[0].type).toBe('upload');
  });

  it("shows the form's own steps for a confirmed work version", async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.template.steps).toEqual(newWorkTemplate.steps);
  });

  it("loads the upload page's details and slots for a new work", async () => {
    const details = { cdnKey: 'cdn_w_4f2a', title: '' };
    loadWorkUploadDetails.mockResolvedValue(details);
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.uploadDetails).toBe(details);
    expect(Object.keys(loaded?.uploadConfig ?? {})).toEqual(['manuscript', 'other']);
  });

  it("sends the owner back to the work when a new work's version is gone", async () => {
    findWorkByVersion.mockResolvedValue(null);
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const thrown = await loadDraft(ctx, params, new URLSearchParams()).catch((error) => error);
    expect((thrown as Response).headers.get('Location')).toBe('/app/works/w_4f2a');
  });

  it("loads the site's header: title, description and logo, without its domain", async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.site).toEqual({
      title: 'Test Site',
      description: 'Preprint server for the biological sciences',
      metadata: { logo: 'test-site.svg' },
    });
    expect(loaded).not.toHaveProperty('domain');
  });

  it("gives the Checks step's editor the licenses and statements the step offers", async () => {
    const licenses = [{ id: 'CC-BY-4.0', label: 'CC BY 4.0' }];
    getFormTemplate.mockReturnValue({
      ...checksTemplate,
      steps: [{ type: 'checks', title: 'Checks', licenses, noFunding: 'Unfunded.' }],
    });
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion('Gardeners take notes'));
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.checksEditing?.choices).toEqual({ licenses, noFunding: 'Unfunded.' });
  });

  it('loads no upload details for a confirmed work version', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.uploadDetails).toBeUndefined();
    expect(loaded?.uploadConfig).toBeUndefined();
    expect(loadWorkUploadDetails).not.toHaveBeenCalled();
  });
});

describe('the step a draft resumes at', () => {
  const savedOnPreview = {
    form: { template: 'test-form', version: 1, resumeStep: { index: 1, version: 1 } },
  };

  beforeEach(() => {
    saveWorkFields.mockReset();
    saveWorkFields.mockResolvedValue({ ok: true });
    submit.mockResolvedValue({ ok: true });
  });

  it('opens a draft without a step in the address at the step it saved', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetFormDraft.mockResolvedValue({ ...formDraft(false), metadata: savedOnPreview });
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.stepIndex).toBe(1);
  });

  it('opens the step in the address over the one the draft saved', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetFormDraft.mockResolvedValue({ ...formDraft(false), metadata: savedOnPreview });
    const loaded = await loadDraft(ctx, params, new URLSearchParams('step=1'));
    expect(loaded?.stepIndex).toBe(0);
  });

  it.each(['save', 'finish-later'])('saves the current step on %s', async (intent) => {
    await post('step=1', { intent });
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: 0,
      version: 1,
    });
  });

  it('shows why the step could not be saved instead of moving on', async () => {
    const message = 'This draft changed while you were saving. Reload the page and try again.';
    saveResumeStep.mockResolvedValue({ ok: false, message });
    expect(await post('step=1', { intent: 'next' })).toEqual({ error: message });
  });

  it('saves the step Next goes to', async () => {
    await post('step=1', { intent: 'next' });
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: 1,
      version: 1,
    });
  });

  it('saves the step and its answers when the author leaves, and stays on the page', async () => {
    const response = await post('step=1', { intent: 'leave', [CHECKS_FIELD.license]: 'CC-BY-4.0' });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { license: 'CC-BY-4.0' },
    });
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: 0,
      version: 1,
    });
    expect(response).toEqual({ ok: true });
  });

  it('tells the author why the step could not be saved when they leave', async () => {
    const response = await post('step=1', {
      intent: 'leave',
      [CHECKS_FIELD.funder]: '',
      [CHECKS_FIELD.award]: 'R01-GM123456',
    });
    expect(response).toEqual({ error: 'Add the funder of award R01-GM123456' });
    expect(saveResumeStep).not.toHaveBeenCalled();
  });

  it('saves no step when the step itself is refused', async () => {
    saveWorkFields.mockResolvedValue({ ok: false, message: 'Add a license' });
    await post('step=1', { intent: 'next' });
    expect(saveResumeStep).not.toHaveBeenCalled();
  });

  it('saves no step on submit, since the version is no longer a draft', async () => {
    await post('step=2', { intent: 'submit' });
    expect(submit).toHaveBeenCalled();
    expect(saveResumeStep).not.toHaveBeenCalled();
  });
});

describe("draftAction on the upload page's edits", () => {
  beforeEach(() => {
    saveWorkFields.mockReset();
    saveWorkFields.mockResolvedValue({ ok: true });
  });

  it.each([
    ['a new work', true],
    ['a confirmed work version', false],
  ])('saves the title of %s through the work fields', async (_, workVersionDraft) => {
    dbGetFormDraft.mockResolvedValue(formDraft(workVersionDraft));
    const title = 'FGFR2/3 signalling in the developing cortex';
    const response = await post('', { intent: 'update-title', title });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { title },
    });
    expect(response).toEqual({ ok: true });
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
  });

  it("forwards a new work's file edits to the upload page's handler when the address has no ?step=", async () => {
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const response = await post('', { intent: 'stage', slot: 'manuscript' });
    expect(handleWorkVersionEdit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ workId: 'w_4f2a', workVersionId: 'wv_7d31' }),
      expect.any(FormData),
    );
    expect(response).toEqual({ ok: true });
  });

  it('refuses file edits on a draft for a confirmed work version', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const response = await post('', { intent: 'stage', slot: 'manuscript' });
    expect(response).toMatchObject({ init: { status: 403 } });
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
    expect(saveWorkFields).not.toHaveBeenCalled();
  });
});

const UPLOAD_STEP = 'step=1';
const DETAILS_STEP = 'step=3';
const FILES_INDEX = 1;
const fgfrTitle = 'FGFR2/3 signalling in the developing cortex';
const wangAndZhu = {
  authors: [
    { id: 'wang', name: 'Wang', affiliationIds: [] },
    { id: 'zhu', name: 'Zhu', affiliationIds: [] },
  ],
  affiliations: [],
};

const manuscriptFiles = { 'manuscript.docx': { slot: 'manuscript' } };

function storedVersion(title: string, files: Record<string, unknown> = {}) {
  return {
    title,
    authors: ['Wang'],
    author_details: [{ id: 'wang', name: 'Wang', affiliationIds: [] }],
    metadata: { files },
  };
}

describe("draftAction on a new work's Upload manuscript and Details", () => {
  beforeEach(() => {
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetDraftWorkVersion.mockReset();
    saveWorkFields.mockReset();
    saveWorkFields.mockResolvedValue({ ok: true });
  });

  it('asks for the manuscript before leaving Upload manuscript', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(''));
    const response = await post(UPLOAD_STEP, { intent: 'next' });
    expect(response).toEqual({ error: 'Upload your manuscript to continue' });
  });

  it('goes on to Files once the manuscript is uploaded', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(
      storedVersion('', { 'manuscript/cortex.docx': { slot: 'manuscript', name: 'cortex.docx' } }),
    );
    const response = await post(UPLOAD_STEP, { intent: 'next' });
    expect((response as Response).headers.get('Location')).toBe(draftHref(params, FILES_INDEX));
  });

  it('asks for a title before confirming the work', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion('  ', manuscriptFiles));
    const response = await post(DETAILS_STEP, {
      intent: 'next',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(response).toEqual({ error: 'Add a title to continue' });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { authorMetadata: wangAndZhu },
    });
  });

  it('confirms a work with a typed title and nothing extracted, then goes to the step after Files', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    const response = await post(DETAILS_STEP, {
      intent: 'next',
      authorMetadata: JSON.stringify({ authors: [], affiliations: [] }),
      thumbnail: '',
    });
    expect(confirmWorkVersion).toHaveBeenCalledWith(
      expect.anything(),
      { workId: 'w_4f2a', workVersionId: 'wv_7d31' },
      { authorMetadata: { authors: [], affiliations: [] }, thumbnail: undefined },
    );
    expect((response as Response).headers.get('Location')).toBe(
      draftHref(params, stepAfterConfirm(newWorkTemplate as ScmsCore.FormTemplate)),
    );
  });

  it("saves the step after Files counted in the confirmed work's form, which drops Upload and Details", async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    await post(DETAILS_STEP, { intent: 'next', thumbnail: '' });
    const afterFiles = stepAfterConfirm(newWorkTemplate as ScmsCore.FormTemplate);
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: afterFiles,
      version: 1,
    });
    expect(newWorkTemplate.steps[afterFiles].type).toBe('preview');
  });

  it('keeps a new work on Details when the author leaves, without confirming it', async () => {
    const response = await post(DETAILS_STEP, {
      intent: 'leave',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(response).toEqual({ ok: true });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: 2,
      version: 1,
    });
  });

  it('confirms with the authors on screen, not the last saved ones', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    await post(DETAILS_STEP, {
      intent: 'next',
      authorMetadata: JSON.stringify(wangAndZhu),
      thumbnail: 'fig1.webp',
    });
    expect(confirmWorkVersion).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      authorMetadata: wangAndZhu,
      thumbnail: 'fig1.webp',
    });
  });

  it("stays on Details with the confirm's message when it fails", async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    const message = 'You do not have permission to dispatch checks for this work';
    confirmWorkVersion.mockResolvedValue({ ok: false, status: 403, type: 'general', message });
    const response = await post(DETAILS_STEP, {
      intent: 'next',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(response).toEqual({ error: message });
  });

  it('leaves Details for later without confirming the work, back to My Works', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(''));
    const response = await post(DETAILS_STEP, {
      intent: 'finish-later',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { authorMetadata: wangAndZhu },
    });
    expect((response as Response).headers.get('Location')).toBe('/app/works');
  });

  it('saves Details without confirming the work', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    const response = await post(DETAILS_STEP, {
      intent: 'save',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect((response as Response).headers.get('Location')).toBe(draftHref(params, 2));
  });
});

describe("draftAction submitting a new work's draft", () => {
  it('refuses to submit before Details has confirmed the work version', async () => {
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const lastStep = withNewWorkSteps(newWorkTemplate as never).steps.length;
    const response = await post(`step=${lastStep}`, { intent: 'submit' });
    expect(response).toEqual({ error: 'Finish the Details step before you submit' });
    expect(submit).not.toHaveBeenCalled();
  });
});
