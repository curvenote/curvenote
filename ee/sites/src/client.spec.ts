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
