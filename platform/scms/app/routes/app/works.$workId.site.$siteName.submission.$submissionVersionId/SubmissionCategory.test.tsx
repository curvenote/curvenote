/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SubmissionCategory } from './SubmissionCategory';

const kind = { name: 'research-article', content: { title: 'Research Article' } };

describe('SubmissionCategory', () => {
  it('shows the collection description the site admin wrote', () => {
    const html = renderToStaticMarkup(
      <SubmissionCategory
        collection={{
          name: 'preprints',
          content: {
            title: 'Preprints',
            description: 'Early research shared before peer review.',
          },
        }}
        kind={kind}
      />,
    );
    expect(html).toContain('Preprints');
    expect(html).toContain('Early research shared before peer review.');
  });

  it('falls back to the name when the content has no title', () => {
    const html = renderToStaticMarkup(
      <SubmissionCategory collection={{ name: 'preprints', content: {} }} kind={kind} />,
    );
    expect(html).toContain('preprints');
  });

  it('leaves out a blank description', () => {
    const html = renderToStaticMarkup(
      <SubmissionCategory
        collection={{ name: 'preprints', content: { title: 'Preprints', description: '  ' } }}
        kind={kind}
      />,
    );
    expect(html.match(/<p/g)).toBeNull();
  });
});
