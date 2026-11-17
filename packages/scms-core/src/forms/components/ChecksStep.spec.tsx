// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ChecksRow } from '../checks.js';
import type { ChecksEditing } from '../checksEditing.js';
import { ChecksStep } from './ChecksStep.js';
import { renderedForm } from './test/postedForm.js';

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

    const licensed: ChecksEditing = {
      ...editing,
      choices: { licenses: [{ id: 'CC-BY-4.0', label: 'CC BY 4.0' }] },
    };
    const twoMissing: ChecksRow[] = [
      {
        id: 'abstract-exists',
        label: 'Abstract',
        value: '',
        issues: [{ message: 'No abstract found' }],
      },
      { id: 'license-exists', label: 'License', value: '', issues: [{ message: 'No license' }] },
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

    it('shows each missing item closed, with its action', () => {
      const html = renderFillable();
      expect(html).toMatch(/<button[^>]*>Add abstract<\/button>/);
      expect(html).not.toContain('name="check:abstract"');
      expect(html).not.toContain('name="check:title"');
    });

    it('offers no other item while one is open, so nothing typed is lost', async () => {
      const { form } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        'Add abstract',
      );
      const buttons = [...form.querySelectorAll('button')].map((button) => button.textContent);
      expect(buttons).not.toContain('Choose a license');
      expect(form.querySelector('[name="check:abstract"]')).not.toBeNull();
    });

    it('offers the other items again once the open one is cancelled', async () => {
      const { form } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        ['Add abstract', 'Cancel', 'Choose a license'],
      );
      expect(form.querySelector('[name="check:abstract"]')).toBeNull();
      expect(form.querySelector('[role="radiogroup"]')).not.toBeNull();
    });

    it('saves only the open item', async () => {
      const { form, posted } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        'Add abstract',
      );
      expect(form.querySelectorAll('button[value="save"]')).toHaveLength(1);
      expect([...posted.keys()]).toEqual(['check:abstract']);
    });

    it('closes an item again on Cancel', async () => {
      const { form } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        ['Add abstract', 'Cancel'],
      );
      expect(form.querySelector('[name="check:abstract"]')).toBeNull();
    });

    it('shows the author editor once, after the last author row', () => {
      const html = renderFillable();
      expect(html.split('Author editor')).toHaveLength(2);
      expect(html.indexOf('Author editor')).toBeGreaterThan(html.indexOf('Corresponding author'));
      expect(html.indexOf('Author editor')).toBeLessThan(html.indexOf('License'));
    });

    it('opens the author editor beside a missing author row, not under one that passes', async () => {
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
      expect(renderFillable(affiliationsMissing)).not.toContain('Author editor');
      const { form } = await renderedForm(
        <ChecksStep
          rows={affiliationsMissing}
          integrity={null}
          editing={editing}
          authorEditor={<p>Author editor</p>}
        />,
        'Edit authors',
      );
      const html = form.innerHTML;
      expect(html.indexOf('Author editor')).toBeGreaterThan(html.indexOf('Affiliations'));
      expect(html.indexOf('Author editor')).toBeLessThan(html.indexOf('From your work'));
    });

    it('offers no action for an item it has no field for', () => {
      const html = renderToStaticMarkup(
        <ChecksStep rows={twoMissing} integrity={null} editing={editing} />,
      );
      expect(html).toContain('Add abstract');
      expect(html).not.toContain('Choose a license');
    });

    it('offers no save until an item is open', () => {
      expect(renderFillable()).not.toContain('value="save"');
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
