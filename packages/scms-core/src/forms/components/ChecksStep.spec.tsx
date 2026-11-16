// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ChecksRow } from '../checks.js';
import type { ChecksEditing } from '../checksEditing.js';
import { ChecksStep } from './ChecksStep.js';

const help = 'Add an affiliation to each author';

const rows: ChecksRow[] = [
  {
    id: 'title',
    label: 'Title',
    value: 'A careful note-taking strategy for small garden projects',
    issues: [],
  },
  {
    id: 'authors',
    label: 'Authors & affiliations',
    value: 'Wang, Zhu, +1 more authors · 1 corresponding',
    issues: [
      { message: 'Zhu does not have an affiliation', help },
      { message: 'Li does not have an affiliation', help },
    ],
  },
];

describe('ChecksStep', () => {
  it('shows each row with its label and value', () => {
    const html = renderToStaticMarkup(<ChecksStep rows={rows} integrity={null} />);
    expect(html).toContain('From your work');
    expect(html).toContain('A careful note-taking strategy for small garden projects');
    expect(html).toContain('Wang, Zhu, +1 more authors · 1 corresponding');
  });

  it('marks a row with no issues as passed and a row with issues as missing', () => {
    const html = renderToStaticMarkup(<ChecksStep rows={rows} integrity={null} />);
    expect(html.match(/aria-label="(Passed|Missing)"/g)).toEqual([
      'aria-label="Missing"',
      'aria-label="Passed"',
    ]);
  });

  it('lists the missing rows first, under their own heading', () => {
    const html = renderToStaticMarkup(<ChecksStep rows={rows} integrity={null} />);
    const order = [
      'Missing from your paper',
      'Authors &amp; affiliations',
      'From your work',
      'A careful note-taking strategy',
    ].map((text) => html.indexOf(text));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('shows no missing heading when every row passes', () => {
    const html = renderToStaticMarkup(<ChecksStep rows={rows.slice(0, 1)} integrity={null} />);
    expect(html).not.toContain('Missing from your paper');
  });

  it('shows the integrity checks after the rows', () => {
    const html = renderToStaticMarkup(<ChecksStep rows={rows} integrity={<p>Integrity</p>} />);
    expect(html.indexOf('Integrity')).toBeGreaterThan(html.indexOf('A careful note-taking'));
  });

  it('lists every issue of a failing row and how to fix them once', () => {
    const html = renderToStaticMarkup(<ChecksStep rows={rows} integrity={null} />);
    expect(html).toContain('Zhu does not have an affiliation');
    expect(html).toContain('Li does not have an affiliation');
    expect(html.split(help)).toHaveLength(2);
  });

  describe('when folded', () => {
    const passing = rows.slice(0, 1);

    it('shows a count instead of the rows when every row passes', () => {
      const html = renderToStaticMarkup(<ChecksStep rows={passing} integrity={null} folded />);
      expect(html).toContain('1 check passed');
      expect(html).not.toContain('A careful note-taking strategy');
    });

    it('counts several passing rows in the plural', () => {
      const html = renderToStaticMarkup(
        <ChecksStep
          rows={[...passing, { ...passing[0], id: 'abstract' }]}
          integrity={null}
          folded
        />,
      );
      expect(html).toContain('2 checks passed');
    });

    it('keeps the rows open when one is missing', () => {
      const html = renderToStaticMarkup(<ChecksStep rows={rows} integrity={null} folded />);
      expect(html).toContain('Missing from your paper');
      expect(html).not.toContain('checks passed');
    });

    it('keeps the integrity checks in view', () => {
      const html = renderToStaticMarkup(
        <ChecksStep rows={passing} integrity={<p>Integrity</p>} folded />,
      );
      expect(html).toContain('<p>Integrity</p>');
    });
  });

  describe('when the author can fill in the missing rows', () => {
    const editing: ChecksEditing = { authorMetadata: { authors: [], affiliations: [] } };
    const fillable: ChecksRow[] = [
      { id: 'title-exists', label: 'Title', value: 'A careful note-taking strategy', issues: [] },
      {
        id: 'abstract-exists',
        label: 'Abstract',
        value: '',
        issues: [{ message: 'No abstract found', help: 'Add an abstract' }],
      },
      { id: 'authors-exist', label: 'Authors', value: 'Wang', issues: [] },
      { id: 'authors-corresponding', label: 'Corresponding author', value: 'Wang', issues: [] },
      { id: 'license-exists', label: 'License', value: 'CC-BY-4.0', issues: [] },
    ];

    function renderFillable(rowsToShow = fillable) {
      return renderToStaticMarkup(
        <ChecksStep
          rows={rowsToShow}
          integrity={null}
          editing={editing}
          authorEditor={<p>Author editor</p>}
        />,
      );
    }

    it('shows an input under a missing row and none under a passed one', () => {
      const html = renderFillable();
      expect(html).toContain('name="check:abstract"');
      expect(html).not.toContain('name="check:title"');
    });

    it('shows the author editor once, after the last author row', () => {
      const html = renderFillable();
      expect(html.split('Author editor')).toHaveLength(2);
      expect(html.indexOf('Author editor')).toBeGreaterThan(html.indexOf('Corresponding author'));
      expect(html.indexOf('Author editor')).toBeLessThan(html.indexOf('License'));
    });

    it('shows the author editor beside a missing author row, not under one that passes', () => {
      const affiliationsMissing: ChecksRow[] = [
        { id: 'authors-exist', label: 'Authors', value: 'Wang', issues: [] },
        {
          id: 'authors-have-affiliations',
          label: 'Affiliations',
          value: '',
          issues: [{ message: 'Wang does not have an affiliation' }],
        },
        { id: 'authors-corresponding', label: 'Corresponding author', value: 'Wang', issues: [] },
      ];
      const html = renderFillable(affiliationsMissing);
      expect(html.indexOf('Author editor')).toBeGreaterThan(html.indexOf('Affiliations'));
      expect(html.indexOf('Author editor')).toBeLessThan(html.indexOf('From your work'));
    });

    it('offers to save while a row is missing, and not once every row passes', () => {
      expect(renderFillable()).toContain('value="save"');
      expect(renderFillable(fillable.filter(({ issues }) => issues.length === 0))).not.toContain(
        'value="save"',
      );
    });

    it('says that what the author fills in is saved to the work', () => {
      expect(renderFillable()).toContain('saved to your work');
    });

    it('shows no inputs, author editor or save when read only', () => {
      const html = renderToStaticMarkup(<ChecksStep rows={fillable} integrity={null} />);
      expect(html).not.toContain('name="check:');
      expect(html).not.toContain('value="save"');
      expect(html).not.toContain('saved to your work');
    });
  });
});
