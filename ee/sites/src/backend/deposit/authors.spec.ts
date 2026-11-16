// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
// eslint-disable-next-line import/no-extraneous-dependencies
import { toXml } from 'xast-util-to-xml';
import { contributorsFromFrontmatter } from './authors.js';
import { normalizeAuthorName } from './authorTypes.js';
import type { SavedAuthor } from './authorTypes.js';

function saved(name: string, type: SavedAuthor['type']): SavedAuthor {
  return { name, normalizedName: normalizeAuthorName(name), type };
}

const PEOPLE = [saved('Ada Lovelace', 'PERSON'), saved('Steve Purves', 'PERSON')];

describe('contributorsFromFrontmatter', () => {
  it('maps nameParsed, ORCID and affiliation records', () => {
    const { element, authors, issues } = contributorsFromFrontmatter(
      {
        authors: [
          {
            id: 'spurves',
            name: 'Steve Purves',
            nameParsed: { literal: 'Steve Purves', given: 'Steve', family: 'Purves' },
            orcid: 'https://orcid.org/0000-0002-0760-5497',
            affiliations: ['curvenote'],
          },
          {
            name: 'Ada Lovelace',
            nameParsed: { literal: 'Ada Lovelace', given: 'Ada', family: 'Lovelace' },
          },
        ],
        affiliations: [
          {
            id: 'curvenote',
            name: 'Curvenote Inc.',
            department: 'Publications Team',
            country: 'Canada',
          },
        ],
      },
      PEOPLE,
    );
    expect(issues).toEqual([]);
    const xml = toXml(element!);
    expect(xml).toContain('<person_name sequence="first" contributor_role="author">');
    expect(xml).toContain('<institution_name>Curvenote Inc.</institution_name>');
    expect(xml).toContain('<institution_department>Publications Team</institution_department>');
    expect(xml).toContain('<ORCID>https://orcid.org/0000-0002-0760-5497</ORCID>');
    expect(xml).toContain('<person_name sequence="additional" contributor_role="author">');
    expect(authors).toEqual([
      { name: 'Steve Purves', orcid: '0000-0002-0760-5497', type: 'PERSON', decidedBy: 'orcid' },
      { name: 'Ada Lovelace', orcid: undefined, type: 'PERSON', decidedBy: 'site' },
    ]);
  });

  it('splits a bare name and warns, and turns bare affiliation strings into institutions', () => {
    const { element, issues } = contributorsFromFrontmatter(
      {
        authors: [{ name: 'John Armitage', affiliations: ['IFP Energies Nouvelles'] }],
      },
      [saved('John Armitage', 'PERSON')],
    );
    const xml = toXml(element!);
    expect(xml).toContain('<given_name>John</given_name><surname>Armitage</surname>');
    expect(xml).toContain('<institution_name>IFP Energies Nouvelles</institution_name>');
    expect(issues).toEqual([
      {
        severity: 'warning',
        code: 'author_name_unparsed',
        message:
          'Name of "John Armitage" was split on its last space; check given and family names.',
        path: 'authors[0]',
      },
    ]);
  });

  it('returns no element and a warning when there are no authors', () => {
    expect(contributorsFromFrontmatter({}, [])).toEqual({
      element: undefined,
      authors: [],
      issues: [{ severity: 'warning', code: 'missing_authors', message: 'No authors found' }],
    });
  });

  it('uppercases a lowercase orcid check digit for Crossref (orcid_t only accepts X)', () => {
    const { element, issues } = contributorsFromFrontmatter(
      {
        authors: [
          {
            name: 'Steve Purves',
            nameParsed: { literal: 'Steve Purves', given: 'Steve', family: 'Purves' },
            orcid: 'https://orcid.org/0000-0002-1825-009x',
          },
        ],
      },
      [],
    );
    expect(issues).toEqual([]);
    const xml = toXml(element!);
    expect(xml).toContain('<ORCID>https://orcid.org/0000-0002-1825-009X</ORCID>');
  });

  it('leaves every author without an ORCID the site has not answered untyped, built as a person', () => {
    const { element, authors, issues } = contributorsFromFrontmatter(
      {
        authors: [
          { name: 'Steve Purves', nameParsed: { given: 'Steve', family: 'Purves' } },
          { name: 'n.orth', nameParsed: { literal: 'n.orth', family: 'n.orth' } },
          {
            name: 'Count All Pebbles',
            nameParsed: { literal: 'Count All Pebbles', given: 'Count All', family: 'Pebbles' },
          },
        ],
      },
      [saved('Steve Purves', 'PERSON')],
    );
    expect(toXml(element!)).toContain(
      '<person_name sequence="additional" contributor_role="author"><surname>n.orth</surname>',
    );
    expect(authors.map(({ name, type }) => [name, type])).toEqual([
      ['Steve Purves', 'PERSON'],
      ['n.orth', null],
      ['Count All Pebbles', null],
    ]);
    expect(issues).toEqual([]);
  });

  it('deposits an author the site saved as an organization, with no question', () => {
    const { element, authors, issues } = contributorsFromFrontmatter(
      {
        authors: [
          {
            name: 'Count All Pebbles',
            nameParsed: { literal: 'Count All Pebbles', given: 'Count All', family: 'Pebbles' },
          },
        ],
      },
      [saved('Count All Pebbles', 'ORGANIZATION')],
    );
    expect(issues).toEqual([]);
    expect(toXml(element!)).toBe(
      '<contributors><organization sequence="first" contributor_role="author">Count All Pebbles</organization></contributors>',
    );
    expect(authors).toEqual([
      { name: 'Count All Pebbles', type: 'ORGANIZATION', decidedBy: 'site' },
    ]);
  });

  it('suggests the type saved under a similar spelling, still to be confirmed', () => {
    const { element, authors, issues } = contributorsFromFrontmatter(
      { authors: [{ name: 'n orth' }] },
      [saved('n.orth', 'ORGANIZATION')],
    );
    expect(toXml(element!)).toContain('<organization sequence="first"');
    expect(authors).toEqual([
      {
        name: 'n orth',
        type: 'ORGANIZATION',
        decidedBy: 'similar',
        savedAs: 'n.orth',
        nameSplit: { given: 'n', family: 'orth' },
      },
    ]);
    expect(issues).toEqual([]);
  });

  it('says how each name split on its last space would reach Crossref, whatever its type', () => {
    const { authors } = contributorsFromFrontmatter(
      {
        authors: [
          { name: 'Count All Pebbles' },
          { name: 'Rowan Ellis', collaboration: true },
          { name: 'Ada Lovelace', nameParsed: { given: 'Ada', family: 'Lovelace' } },
          { name: 'Plato' },
        ],
      },
      [],
    );
    expect(authors.map((author) => author.nameSplit)).toEqual([
      { given: 'Count All', family: 'Pebbles' },
      { given: 'Rowan', family: 'Ellis' },
      undefined,
      undefined,
    ]);
  });

  it('blocks on an author with no name instead of leaving them out', () => {
    const { element, issues } = contributorsFromFrontmatter(
      {
        authors: [{ name: 'Steve Purves', nameParsed: { given: 'Steve', family: 'Purves' } }, {}],
      },
      PEOPLE,
    );
    expect(toXml(element!)).toContain('Purves');
    expect(issues).toEqual([
      {
        severity: 'blocking',
        code: 'author_missing_name',
        message: 'An author has no name. Add it before registering the DOI.',
        path: 'authors[1]',
      },
    ]);
  });

  it('deposits a collaboration as an organization, in author order', () => {
    const { element, authors, issues } = contributorsFromFrontmatter(
      {
        authors: [
          { name: 'NorthLabs', collaboration: true },
          { name: 'Steve Purves', nameParsed: { given: 'Steve', family: 'Purves' } },
          { name: 'Project Jupyter', collaboration: true },
        ],
      },
      PEOPLE,
    );
    expect(issues).toEqual([]);
    const xml = toXml(element!);
    expect(xml).toContain(
      '<contributors><organization sequence="first" contributor_role="author">NorthLabs</organization><person_name sequence="additional" contributor_role="author">',
    );
    expect(xml).toContain(
      '<organization sequence="additional" contributor_role="author">Project Jupyter</organization></contributors>',
    );
    expect(authors.map((author) => author.name)).toEqual([
      'NorthLabs',
      'Steve Purves',
      'Project Jupyter',
    ]);
  });
});
