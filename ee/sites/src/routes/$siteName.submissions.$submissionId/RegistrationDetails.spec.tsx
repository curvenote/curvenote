// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RegistrationDetails } from './RegistrationDetails.js';

const summary = {
  contentType: 'PREPRINT' as const,
  title: 'La Palma Seismicity 2021',
  date: '2022-10-11',
  authors: [{ name: 'Steve Purves' }],
  hasAbstract: true,
  citationCount: 1,
};

const resolvesTo = 'https://example.com/articles/a-paper';

describe('RegistrationDetails', () => {
  it('shows a Preprint without a journal', () => {
    const html = renderToStaticMarkup(
      <RegistrationDetails prefix="10.62329" summary={summary} resolvesTo={resolvesTo} />,
    );
    expect(html).toContain('Preprint');
    expect(html).not.toContain('>Journal<');
  });

  it('shows a Journal Article with its journal', () => {
    const html = renderToStaticMarkup(
      <RegistrationDetails
        prefix="10.69761"
        resolvesTo={resolvesTo}
        summary={{
          ...summary,
          contentType: 'JOURNAL_ARTICLE',
          journal: { title: 'Elemental Microscopy', doi: '10.69761/EM' },
        }}
      />,
    );
    expect(html).toContain('Journal Article');
    expect(html).toContain('Elemental Microscopy (10.69761/EM)');
  });

  it('shows a journal without DOI by its title alone', () => {
    const html = renderToStaticMarkup(
      <RegistrationDetails
        prefix="10.55120"
        resolvesTo={resolvesTo}
        summary={{
          ...summary,
          contentType: 'JOURNAL_ARTICLE',
          journal: { title: 'Coastal Ecology Letters' },
        }}
      />,
    );
    expect(html).toContain('Coastal Ecology Letters</dd>');
  });

  it('shows the posting server of a Preprint', () => {
    const html = renderToStaticMarkup(
      <RegistrationDetails
        prefix="10.62329"
        resolvesTo={resolvesTo}
        summary={{ ...summary, postingServer: 'Volcano Lab' }}
      />,
    );
    expect(html).toContain('Posting server');
    expect(html).toContain('Volcano Lab');
  });

  it('omits the posting server when the summary has none', () => {
    const html = renderToStaticMarkup(
      <RegistrationDetails prefix="10.62329" summary={summary} resolvesTo={resolvesTo} />,
    );
    expect(html).not.toContain('Posting server');
  });

  it('lists where the DOI resolves to and the versioning as rows of the details list', () => {
    const html = renderToStaticMarkup(
      <RegistrationDetails prefix="10.62329" summary={summary} resolvesTo={resolvesTo} />,
    );
    expect(html).toMatch(
      /<dt[^>]*>Resolves to<\/dt><dd[^>]*><a href="https:\/\/example.com\/articles\/a-paper"/,
    );
    expect(html).toMatch(
      /<dt[^>]*>Versioning<\/dt><dd[^>]*>Points to the latest published version of the Work<\/dd>/,
    );
    expect(html).not.toMatch(/<p[ >]/);
  });
});
