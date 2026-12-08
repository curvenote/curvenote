// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
// eslint-disable-next-line import/no-extraneous-dependencies
import { toXml } from 'xast-util-to-xml';
import { journalDepositXml } from './journal.js';

const article = {
  title: 'An article',
  publication_dates: [new Date('2025-10-21T00:00:00.000Z')],
  doi_data: { doi: '10.69761/abcd1234', resource: 'https://doi.example.com/10.69761/abcd1234' },
};

describe('journalDepositXml', () => {
  it('writes journal_metadata in schema order, then the article', () => {
    const xml = toXml(
      journalDepositXml(
        {
          title: 'Journal of Examples',
          abbrevTitle: 'JEx',
          doi: '10.5555/jex',
          issnElectronic: '2049-3630',
          issnPrint: '0317-8471',
        },
        'https://jex.example.org',
        article,
      ),
    );
    expect(xml).toContain(
      '<journal><journal_metadata><full_title>Journal of Examples</full_title>' +
        '<abbrev_title>JEx</abbrev_title>' +
        '<issn media_type="electronic">2049-3630</issn><issn media_type="print">0317-8471</issn>' +
        '<doi_data><doi>10.5555/jex</doi><resource content_version="vor">https://jex.example.org</resource></doi_data>' +
        '</journal_metadata><journal_article>',
    );
    expect(xml).toContain(
      '<publication_date media_type="online"><month>10</month><day>21</day><year>2025</year></publication_date>',
    );
  });

  it('writes no journal doi_data for a journal Crossref knows by its ISSN alone', () => {
    const xml = toXml(
      journalDepositXml(
        { title: 'Coastal Ecology Letters', issnElectronic: '2768-4512' },
        'https://coastal-ecology.example.org',
        article,
      ),
    );
    expect(xml).toContain(
      '<journal_metadata><full_title>Coastal Ecology Letters</full_title>' +
        '<issn media_type="electronic">2768-4512</issn></journal_metadata>',
    );
  });

  it('leaves out what the journal does not have', () => {
    const xml = toXml(
      journalDepositXml(
        { title: 'Elemental Microscopy', doi: '10.69761/EM' },
        'https://www.elementalmicroscopy.org',
        article,
      ),
    );
    expect(xml).not.toContain('<abbrev_title>');
    expect(xml).not.toContain('<issn');
  });
});
