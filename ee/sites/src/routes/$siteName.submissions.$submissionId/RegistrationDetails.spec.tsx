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

describe('RegistrationDetails', () => {
  it('shows a Preprint without a journal', () => {
    const html = renderToStaticMarkup(<RegistrationDetails prefix="10.62329" summary={summary} />);
    expect(html).toContain('Preprint');
    expect(html).not.toContain('>Journal<');
  });

  it('shows a Journal Article with its journal', () => {
    const html = renderToStaticMarkup(
      <RegistrationDetails
        prefix="10.69761"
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
});
