// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { getSiteFormTemplate } from '@curvenote/scms-core';
import { extension } from './client.js';
import { curvenoteArticleTemplate } from './forms/curvenote-article.generated.js';

const config = { app: { extensions: { sites: {} } } } as unknown as AppConfig;

describe('sites extension forms', () => {
  it('gives Curvenote sites the Curvenote article form', () => {
    expect(getSiteFormTemplate(config, [extension], 'curvenote-testing')).toEqual(
      curvenoteArticleTemplate,
    );
  });
});

describe('sites extension emails', () => {
  it('offers both DOI outcome emails to the Email Test page', () => {
    const templates = extension.getEmailTemplates!();

    expect(templates.map((template) => template.eventType)).toEqual([
      'DOI_REGISTRATION_FAILED',
      'DOI_REGISTRATION_COMPLETED',
    ]);
    expect(templates.every((template) => template.templateInfo)).toBe(true);
  });
});
