// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { FormTemplate } from './schema.js';
import {
  canStartFromUpload,
  findFilesStep,
  isNewWorkStep,
  stepAfterConfirm,
  withNewWorkSteps,
} from './newWorkSteps.js';

const filesFirstForm: FormTemplate = {
  id: 'test-site-upload',
  version: 1,
  title: 'Test site upload',
  steps: [
    {
      type: 'files',
      title: 'Files',
      certification: 'I confirm these are the files to send to the site.',
      slots: [{ slot: 'manuscript', label: 'Manuscript', optional: false, multiple: false }],
    },
    { type: 'checks', title: 'Checks' },
    {
      type: 'questions',
      title: 'Categorize',
      questions: [
        {
          id: 'research',
          title: 'How would you describe your research?',
          options: [{ id: 'biological', label: 'Biological research' }],
        },
      ],
    },
    {
      type: 'statements',
      title: 'Policies',
      statements: [{ id: 'not-published', text: 'This manuscript has not been published.' }],
    },
    { type: 'preview', title: 'Preview & submit' },
  ],
};

const articleLike: FormTemplate = {
  id: 'curvenote-article',
  version: 1,
  title: 'Curvenote article',
  steps: [{ type: 'kind-and-collection', title: 'Categorize' }],
};

describe('withNewWorkSteps', () => {
  it('puts Upload manuscript before Files and Details after it', () => {
    const steps = withNewWorkSteps(filesFirstForm).steps.map(({ type }) => type);
    expect(steps).toEqual([
      'upload',
      'files',
      'details',
      'checks',
      'questions',
      'statements',
      'preview',
    ]);
  });

  it('titles the inserted steps', () => {
    const steps = withNewWorkSteps(filesFirstForm).steps;
    expect(steps[0]).toEqual({ type: 'upload', title: 'Upload' });
    expect(steps[2]).toEqual({ type: 'details', title: 'Details' });
  });
});

describe('stepAfterConfirm', () => {
  it('lands on the step after Files once the work is confirmed', () => {
    expect(stepAfterConfirm(filesFirstForm)).toBe(1);
    expect(filesFirstForm.steps[stepAfterConfirm(filesFirstForm)].type).toBe('checks');
  });

  it('throws what withNewWorkSteps throws for a form without a Files step', () => {
    expect(() => stepAfterConfirm(articleLike)).toThrow(
      'A form needs a Files step to start from an upload',
    );
  });
});

describe('canStartFromUpload', () => {
  it('starts from an upload only when the form has a Files step', () => {
    expect(canStartFromUpload(filesFirstForm)).toBe(true);
    expect(canStartFromUpload(articleLike)).toBe(false);
    expect(() => withNewWorkSteps(articleLike)).toThrow(
      'A form needs a Files step to start from an upload',
    );
  });
});

describe('findFilesStep', () => {
  it("finds the Files step among a new work's inserted steps", () => {
    expect(findFilesStep(withNewWorkSteps(filesFirstForm))).toBe(filesFirstForm.steps[0]);
  });

  it('finds nothing in a form without a Files step', () => {
    expect(findFilesStep(articleLike)).toBeUndefined();
  });
});

describe('isNewWorkStep', () => {
  it("picks out only the steps a new work's draft inserts", () => {
    const inserted = withNewWorkSteps(filesFirstForm).steps.filter(isNewWorkStep);
    expect(inserted.map(({ type }) => type)).toEqual(['upload', 'details']);
  });
});
