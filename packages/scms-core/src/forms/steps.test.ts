// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import type { FormTemplate } from './schema.js';
import { hasOwnHeading, isLastStep, parseStepIndex, stepSearch } from './steps.js';

const template: FormTemplate = {
  id: 'curvenote-article',
  version: 1,
  title: 'Curvenote article',
  steps: [
    { type: 'kind-and-collection', title: 'Categorize' },
    { type: 'preview', title: 'Preview & submit' },
  ],
};

describe('parseStepIndex', () => {
  it('turns the step number in the address into its index', () => {
    expect(parseStepIndex(template, new URLSearchParams('step=1'))).toBe(0);
    expect(parseStepIndex(template, new URLSearchParams('step=2'))).toBe(1);
  });

  it.each(['step=99', 'step=0', 'step=-1', 'step=abc', 'step=1.5', 'step=', ''])(
    'has no step for %j',
    (query) => {
      expect(parseStepIndex(template, new URLSearchParams(query))).toBeUndefined();
    },
  );
});

describe('stepSearch', () => {
  it('numbers steps from one', () => {
    expect(stepSearch(1)).toBe('?step=2');
  });
});

describe('isLastStep', () => {
  it('is true only for the final step', () => {
    expect(isLastStep(template, 1)).toBe(true);
    expect(isLastStep(template, 0)).toBe(false);
  });
});

describe('hasOwnHeading', () => {
  it.each([
    [{ type: 'preview', title: 'Summary' }, true],
    [{ type: 'questions', title: 'Categorize', questions: [] }, true],
    [{ type: 'checks', title: 'Checks' }, false],
    [{ type: 'upload', title: 'Upload' }, false],
  ] as const)('says whether %o leads with its own heading', (step, expected) => {
    expect(hasOwnHeading(step as Parameters<typeof hasOwnHeading>[0])).toBe(expected);
  });
});
