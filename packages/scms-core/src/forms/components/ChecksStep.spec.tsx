// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ChecksRow } from '../checks.js';
import type { ChecksEditing } from '../checksEditing.js';
import { ChecksStep } from './ChecksStep.js';
import { renderedForm } from './test/postedForm.js';

const help = 'Add an affiliation to each author';

function rowHtml(html: string, label: string): string {
  const item = html.split('<li').find((part) => part.includes(`<span>${label}</span>`));
  if (item === undefined) {
    throw new Error(`No row is labeled "${label}"`);
  }
  return item;
}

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
    expect(html).toContain('A careful note-taking strategy for small garden projects');
    expect(html).toContain('Wang, Zhu, +1 more authors · 1 corresponding');
  });

  it('marks a row with no issues as passed and a row with issues as missing', () => {
    const html = renderToStaticMarkup(<ChecksStep rows={rows} integrity={null} />);
    expect(html.match(/aria-label="(Passed|Missing)"/g)).toEqual([
      'aria-label="Passed"',
      'aria-label="Missing"',
    ]);
  });

  it('keeps the rows in the order given', () => {
    const html = renderToStaticMarkup(<ChecksStep rows={rows} integrity={null} />);
    expect(html.indexOf('Title')).toBeLessThan(html.indexOf('Authors &amp; affiliations'));
    expect(html).not.toContain('Missing from your paper');
    expect(html).not.toContain('From your work');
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

  describe('an optional row that fails', () => {
    const orcid: ChecksRow = {
      id: 'authors-have-orcid',
      label: 'ORCID',
      value: '1 author with an ORCID',
      issues: [
        { message: 'Grace does not have an ORCID' },
        { message: 'Alan does not have an ORCID' },
      ],
      optional: true,
    };
    const editing: ChecksEditing = {
      authorMetadata: { authors: [], affiliations: [] },
      values: { title: 'A careful note-taking strategy' },
    };

    it('shows a Recommended tag and its issues in the read-only list', () => {
      const html = rowHtml(
        renderToStaticMarkup(<ChecksStep rows={[orcid]} integrity={null} />),
        'ORCID',
      );
      expect(html).toContain('Recommended');
      expect(html).toContain('Grace does not have an ORCID');
      expect(html).toContain('Alan does not have an ORCID');
    });

    it('keeps its Edit authors button in the editable list', () => {
      const html = rowHtml(
        renderToStaticMarkup(
          <ChecksStep rows={[orcid]} integrity={null} editing={editing} authorEditor={null} />,
        ),
        'Authors',
      );
      expect(html).not.toContain('>Recommended<');
      expect(html).toContain('ORCID');
      expect(html).toContain('Edit authors');
      expect(html).toContain('Grace does not have an ORCID');
    });

    it('labels its status Recommended, not Missing, in both lists', () => {
      const readOnly = renderToStaticMarkup(<ChecksStep rows={[orcid]} integrity={null} />);
      const editable = renderToStaticMarkup(
        <ChecksStep rows={[orcid]} integrity={null} editing={editing} authorEditor={null} />,
      );
      for (const html of [readOnly, editable]) {
        expect(html).toContain('aria-label="Recommended"');
        expect(html).not.toContain('aria-label="Missing"');
        expect(html).not.toContain('bg-amber-100');
      }
    });

    it('still labels a failing required row Missing', () => {
      const required: ChecksRow = { ...orcid, optional: false };
      const html = renderToStaticMarkup(<ChecksStep rows={[required]} integrity={null} />);
      expect(html).toContain('aria-label="Missing"');
      expect(html).not.toContain('aria-label="Recommended"');
    });

    it('labels it Passed once it passes', () => {
      const passing: ChecksRow = { ...orcid, issues: [] };
      const html = renderToStaticMarkup(<ChecksStep rows={[passing]} integrity={null} />);
      expect(html).toContain('aria-label="Passed"');
    });

    it('shows no tag once it passes', () => {
      const passing: ChecksRow = { ...orcid, issues: [] };
      const html = renderToStaticMarkup(
        <ChecksStep rows={[passing]} integrity={null} editing={editing} authorEditor={null} />,
      );
      expect(html).not.toContain('Recommended');
    });
  });

  describe('when the author can fill in the missing rows', () => {
    const editing: ChecksEditing = {
      authorMetadata: { authors: [], affiliations: [] },
      values: { title: 'A careful note-taking strategy' },
    };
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

    it('keeps the other items buttons while one is open', async () => {
      const { form } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        'Add abstract',
      );
      const buttons = [...form.querySelectorAll('button')].map((button) => button.textContent);
      expect(buttons).toContain('Choose a license');
      expect(form.querySelector('textarea[placeholder="Abstract"]')).not.toBeNull();
    });

    it('opens another item once the open one is closed', async () => {
      const { form } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        ['Add abstract', 'Close', 'Choose a license'],
      );
      expect(form.querySelector('textarea[placeholder="Abstract"]')).toBeNull();
      expect(form.querySelector('[role="radiogroup"]')).not.toBeNull();
    });

    it('offers the other items again once the open one is saved', async () => {
      const abstractSaved: ChecksRow[] = [
        { ...twoMissing[0], value: 'Gardeners swap new tips', issues: [] },
        twoMissing[1],
      ];
      const { form } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        'Add abstract',
        <ChecksStep rows={abstractSaved} integrity={null} editing={licensed} />,
      );
      const buttons = [...form.querySelectorAll('button')].map((button) => button.textContent);
      expect(buttons).toContain('Choose a license');
    });

    it('keeps the open item open when its save fails', async () => {
      const { form } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        'Add abstract',
        <ChecksStep
          rows={twoMissing.map((row) => ({ ...row }))}
          integrity={null}
          editing={licensed}
        />,
      );
      expect(form.querySelector('textarea[placeholder="Abstract"]')).not.toBeNull();
    });

    it('posts nothing from the open item until it is edited', async () => {
      const { form, posted } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        'Add abstract',
      );
      expect(form.querySelectorAll('button[value="save"]')).toHaveLength(0);
      expect([...posted.keys()]).toEqual([]);
    });

    it('closes an item again on Close', async () => {
      const { form } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        ['Add abstract', 'Close'],
      );
      expect(form.querySelector('textarea[placeholder="Abstract"]')).toBeNull();
    });

    it('keeps a fixed row in its place', async () => {
      const abstractSaved: ChecksRow[] = [
        { ...twoMissing[0], value: 'Gardeners swap new tips', issues: [] },
        twoMissing[1],
      ];
      const { form } = await renderedForm(
        <ChecksStep rows={twoMissing} integrity={null} editing={licensed} />,
        'Add abstract',
        <ChecksStep rows={abstractSaved} integrity={null} editing={licensed} />,
      );
      const html = form.innerHTML;
      expect(html.indexOf('Abstract')).toBeLessThan(html.indexOf('License'));
    });

    it('offers Edit authors on a passing author row and Edit on a passing row with a field', () => {
      const html = renderFillable();
      expect(html.match(/<button[^>]*>Edit<\/button>/g)).toHaveLength(1);
      expect(rowHtml(html, 'Authors')).toContain('>Edit authors</button>');
      expect(rowHtml(html, 'Authors')).toContain('Corresponding author');
      expect(html.match(/>Edit authors<\/button>/g)).toHaveLength(1);
      expect(rowHtml(html, 'Title')).toContain('>Edit</button>');
      expect(rowHtml(html, 'License')).not.toContain('<button');
    });

    it('opens the author editor under the reviewed row, with Close', async () => {
      const correspondingOnly = fillable.filter(
        ({ id }) => id !== 'authors-exist' && id !== 'title-exists',
      );
      const { form } = await renderedForm(
        <ChecksStep
          rows={correspondingOnly}
          integrity={null}
          editing={editing}
          authorEditor={<p>Author editor</p>}
        />,
        'Edit authors',
      );
      const html = form.innerHTML;
      const buttons = [...form.querySelectorAll('button')].map((button) => button.textContent);
      expect(html.indexOf('Author editor')).toBeGreaterThan(html.indexOf('Corresponding author'));
      expect(html.indexOf('Author editor')).toBeLessThan(html.indexOf('License'));
      expect(buttons).toContain('Close');
      expect(buttons).not.toContain('Cancel');
    });

    it('shows no author editor until an author row is opened', () => {
      expect(renderFillable()).not.toContain('Author editor');
    });

    it('opens the author editor under the one Authors row, after all its checks', async () => {
      const affiliationsMissing: ChecksRow[] = [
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
      expect(html.indexOf('Author editor')).toBeGreaterThan(html.indexOf('Corresponding author'));
    });

    it('offers Edit authors on the Authors row when Corresponding author fails', () => {
      const correspondingMissing: ChecksRow[] = [
        {
          id: 'authors-corresponding',
          label: 'Corresponding author',
          value: '',
          issues: [{ message: 'No corresponding author has an email' }],
        },
      ];
      const html = rowHtml(renderFillable(correspondingMissing), 'Authors');
      expect(html).toMatch(/<button[^>]*>Edit authors<\/button>/);
    });

    it('keeps the author editor open when the authors are saved', async () => {
      const affiliationsMissing: ChecksRow[] = [
        {
          id: 'authors-have-affiliations',
          label: 'Affiliations',
          value: '',
          issues: [{ message: 'Wang does not have an affiliation' }],
        },
        twoMissing[0],
      ];
      const affiliationsSaved: ChecksRow[] = [
        { ...affiliationsMissing[0], value: 'Harvard Medical School', issues: [] },
        twoMissing[0],
      ];
      const { form } = await renderedForm(
        <ChecksStep
          rows={affiliationsMissing}
          integrity={null}
          editing={editing}
          authorEditor={<p>Author editor</p>}
        />,
        'Edit authors',
        <ChecksStep
          rows={affiliationsSaved}
          integrity={null}
          editing={editing}
          authorEditor={<p>Author editor</p>}
        />,
      );
      expect(form.innerHTML).toContain('Author editor');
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
