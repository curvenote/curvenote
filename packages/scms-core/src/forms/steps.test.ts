// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import type { FormTemplate } from './schema.js';
import {
  furthestStepIndex,
  hasOwnHeading,
  isLastStep,
  parseStepIndex,
  resumeStepIndex,
  stepSearch,
} from './steps.js';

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

describe('furthestStepIndex', () => {
  const stamp = { template: 'curvenote-article', version: 1 };

  function savedAt(resumeStep: object) {
    return { form: { ...stamp, resumeStep } };
  }

  it('reads the furthest step the author reached with this version of the form', () => {
    expect(furthestStepIndex(template, savedAt({ index: 0, version: 1, furthest: 1 }))).toBe(1);
  });

  it('falls back to the saved step for a draft saved before the furthest step was kept', () => {
    expect(furthestStepIndex(template, savedAt({ index: 1, version: 1 }))).toBe(1);
  });

  it('has no furthest step when the form changed version', () => {
    expect(furthestStepIndex(template, savedAt({ index: 1, version: 2, furthest: 1 }))).toBe(
      undefined,
    );
  });

  it.each([[{ form: stamp }], [savedAt({ index: 0, version: 1, furthest: 5 })], [null]])(
    'has no furthest step for %j',
    (metadata) => {
      expect(furthestStepIndex(template, metadata)).toBeUndefined();
    },
  );
});

describe('resumeStepIndex', () => {
  const stamp = { template: 'curvenote-article', version: 1 };

  function savedAt(index: number, version: number) {
    return { form: { ...stamp, resumeStep: { index, version } } };
  }

  it('resumes at the step the draft saved with this version of the form', () => {
    expect(resumeStepIndex(template, savedAt(1, 1))).toBe(1);
  });

  it('starts over when the form changed version since the step was saved', () => {
    expect(resumeStepIndex(template, savedAt(1, 2))).toBeUndefined();
  });

  it.each([[{ form: stamp }], [savedAt(2, 1)], [null]])(
    'has no step to resume at for %j',
    (metadata) => {
      expect(resumeStepIndex(template, metadata)).toBeUndefined();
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
    [{ type: 'details', title: 'Details' }, false],
  ] as const)('says whether %o leads with its own heading', (step, expected) => {
    expect(hasOwnHeading(step as Parameters<typeof hasOwnHeading>[0])).toBe(expected);
  });
});
