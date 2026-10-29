// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { getDefaultFormTemplate } from '@curvenote/scms-core';
import { extension } from './client.js';
import { curvenoteArticleTemplate } from './forms/curvenote-article.generated.js';

const config = { app: { extensions: { sites: {} } } } as unknown as AppConfig;

describe('sites extension forms', () => {
  it('gives Curvenote sites the Curvenote article form', () => {
    expect(getDefaultFormTemplate(config, [extension])).toEqual(curvenoteArticleTemplate);
  });
});
