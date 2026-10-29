// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import type { FormTemplate } from './schema.js';
import { formTemplateStamp, isFormDraft, readFormDraft } from './stamp.js';

const article: FormTemplate = {
  id: 'curvenote-article',
  version: 1,
  title: 'Curvenote article',
  steps: [{ type: 'kind-and-collection', title: 'Categorize' }],
};

describe('formTemplateStamp', () => {
  it('stamps a template with its id and version', () => {
    expect(formTemplateStamp(article)).toEqual({
      template: 'curvenote-article',
      version: 1,
    });
  });
});

describe('readFormDraft', () => {
  const stamped = { form: { template: 'curvenote-article', version: 1 } };

  it('reads the template stamp of a draft a form is filling in', () => {
    expect(readFormDraft({ status: 'DRAFT', metadata: stamped })).toEqual({
      template: 'curvenote-article',
      version: 1,
    });
  });

  it.each([[{}], [null], [undefined], [{ form: 'x' }], [{ form: { template: 'a' } }]])(
    'reads no stamp from a draft with metadata %j',
    (metadata) => {
      expect(readFormDraft({ status: 'DRAFT', metadata })).toBeUndefined();
    },
  );

  it('reads no stamp from a version that was submitted', () => {
    expect(readFormDraft({ status: 'PENDING', metadata: stamped })).toBeUndefined();
  });
});

describe('isFormDraft', () => {
  it('is a draft a form is filling in', () => {
    const metadata = { form: { template: 'curvenote-article', version: 1 } };
    expect(isFormDraft({ status: 'DRAFT', metadata })).toBe(true);
  });

  it('is not a draft without a template stamp', () => {
    expect(isFormDraft({ status: 'DRAFT', metadata: {} })).toBe(false);
  });
});
