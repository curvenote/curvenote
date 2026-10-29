// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import { formTemplateSchema } from './schema.js';

const curvenoteArticle = {
  id: 'curvenote-article',
  version: 1,
  title: 'Curvenote article',
  steps: [{ type: 'kind-and-collection', title: 'Categorize' }],
};

describe('formTemplateSchema', () => {
  it('accepts the Curvenote article template', () => {
    expect(formTemplateSchema.parse(curvenoteArticle)).toEqual(curvenoteArticle);
  });

  it('rejects a version that is not a positive integer', () => {
    expect(formTemplateSchema.safeParse({ ...curvenoteArticle, version: 0 }).success).toBe(false);
  });

  it('rejects a template without steps', () => {
    expect(formTemplateSchema.safeParse({ ...curvenoteArticle, steps: [] }).success).toBe(false);
  });

  it('rejects an unknown step type', () => {
    const template = { ...curvenoteArticle, steps: [{ type: 'files', title: 'Files' }] };
    expect(formTemplateSchema.safeParse(template).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(formTemplateSchema.safeParse({ ...curvenoteArticle, owner: 'x' }).success).toBe(false);
  });
});
