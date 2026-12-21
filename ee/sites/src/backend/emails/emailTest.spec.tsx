// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeAll, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { prerender } from 'react-dom/static';
import type { ExtensionEmailTemplate } from '@curvenote/scms-core';
import { getEmailTemplates } from './emailTest.js';

const asBaseUrl = (path: string) => `https://app.test${path}`;
const emailAssets = 'https://cdn.curvenote.com/static/email';

function valuesThePageStartsWith({ templateInfo }: ExtensionEmailTemplate) {
  const values: Record<string, string | boolean> = {};
  for (const field of templateInfo?.fields ?? []) {
    if (field.optional) {
      values[field.name] = '';
    } else if (field.type === 'url') {
      values[field.name] = asBaseUrl(field.example as string);
    } else {
      values[field.name] = field.example;
    }
  }
  return values;
}

async function draw(template: ExtensionEmailTemplate) {
  const element = createElement(template.component, {
    ...valuesThePageStartsWith(template),
    asBaseUrl,
    emailAssets,
  });
  const { prelude } = await prerender(element);
  return new Response(prelude).text();
}

describe('getEmailTemplates', () => {
  // The templates load DoiEmailExample lazily, and the first render waits for it: seconds on a
  // busy CI runner. Load it here, where a slow import can't time out a test.
  beforeAll(async () => {
    await import('./DoiEmailExample.js');
  }, 60_000);

  it('draws the unsuccessful registration from the values the page starts with', async () => {
    const [failed] = getEmailTemplates();
    const html = await draw(failed);

    expect(failed.templateInfo?.exampleSubject).toBe('DOI not registered: Draft note 12');
    expect(html).toContain('Crossref rejected the metadata');
    expect(html).toContain('Draft note 12');
    expect(html).toContain('href="https://app.test/app/sites/curve-space/submissions/');
  }, 60_000);

  it('draws the registered DOI from the values the page starts with', async () => {
    const [, registered] = getEmailTemplates();
    const html = await draw(registered);

    expect(registered.templateInfo?.exampleSubject).toBe('DOI registered: Draft note 12');
    expect(html).toContain('Your DOI is registered');
    expect(html).toContain('href="https://doi.org/10.62329/abcd1234"');
    expect(html).not.toContain('with a note about the metadata');
  });
});
