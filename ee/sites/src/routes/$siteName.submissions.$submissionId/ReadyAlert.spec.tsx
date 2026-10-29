// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DepositIssue } from '../../backend/deposit/types.js';
import { ReadyAlert } from './ReadyAlert.js';

function warning(message: string): DepositIssue {
  return { severity: 'warning', code: 'missing_abstract', message };
}

function authorWarning(message: string, code: string): DepositIssue {
  return { severity: 'warning', code, message, path: 'authors[1]' };
}

describe('ReadyAlert', () => {
  it('says everything is available in one line, without a callout, when there are no warnings', () => {
    const html = renderToStaticMarkup(<ReadyAlert warnings={[]} />);
    expect(html).toContain('All required information is available.');
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('Ready to register');
  });

  it('lists each warning as its own item under the recommended-metadata sentence', () => {
    const html = renderToStaticMarkup(
      <ReadyAlert
        warnings={[warning('No abstract found'), warning('No license information found')]}
      />,
    );
    expect(html).toContain(
      'This DOI can be registered, but some recommended metadata will not be included:',
    );
    expect(html).toMatch(
      /<ul[^>]*><li>No abstract found<\/li><li>No license information found<\/li><\/ul>/,
    );
  });

  it('lists author warnings apart, as things to check rather than missing metadata', () => {
    const html = renderToStaticMarkup(
      <ReadyAlert
        warnings={[
          warning('No abstract found'),
          authorWarning('Is "NorthLabs" a person or an organization?', 'author_single_name'),
        ]}
      />,
    );
    expect(html).toMatch(/will not be included:<\/span><ul[^>]*><li>No abstract found<\/li><\/ul>/);
    expect(html).toMatch(
      /Check the author information before registering:<\/span><ul[^>]*><li>Is &quot;NorthLabs&quot; a person or an organization\?<\/li><\/ul>/,
    );
  });

  it('leaves out the recommended-metadata sentence when only author warnings remain', () => {
    const html = renderToStaticMarkup(
      <ReadyAlert
        warnings={[authorWarning('Name of "Ada Lovelace" was split…', 'author_name_unparsed')]}
      />,
    );
    expect(html).not.toContain('recommended metadata');
    expect(html).toContain('Check the author information before registering:');
  });
});
