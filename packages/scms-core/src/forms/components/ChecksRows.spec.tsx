// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ChecksRow } from '../checks.js';
import type { ChecksEditing } from '../checksEditing.js';
import { ChecksRows } from './ChecksRows.js';
import { useChecksRowEdit } from './checksRowEdit.js';

class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const editing: ChecksEditing = {
  authorMetadata: { authors: [], affiliations: [] },
  contactName: 'Wang',
  values: { title: 'A careful note-taking strategy', license: 'CC-BY-4.0', phone: '+1 555 0100' },
  choices: {
    licenses: [
      { id: 'CC-BY-4.0', label: 'CC BY 4.0' },
      { id: 'site-only', label: 'Site use only' },
    ],
    noCompetingInterests: 'Nothing to declare.',
  },
};

const rows: ChecksRow[] = [
  { id: 'title-exists', label: 'Title', value: 'A careful note-taking strategy', issues: [] },
  {
    id: 'abstract-exists',
    label: 'Abstract',
    value: '',
    issues: [{ message: 'No abstract found' }],
  },
  { id: 'license-exists', label: 'License', value: 'CC-BY-4.0', issues: [] },
  { id: 'funding-exists', label: 'Funding', value: '2 awards', issues: [] },
  { id: 'authors-exist', label: 'Authors', value: 'Wang', issues: [] },
];

const authorRows: ChecksRow[] = [
  { id: 'authors-exist', label: 'Authors', value: 'Rivera, Okafor, +1 more authors', issues: [] },
  { id: 'authors-have-affiliations', label: 'Affiliations', value: 'All have one', issues: [] },
  { id: 'authors-corresponding', label: 'Corresponding author', value: 'Rivera', issues: [] },
  { id: 'authors-have-orcid', label: 'ORCID', value: '3 authors', issues: [], optional: true },
];

let root: Root | undefined;
let container: HTMLFormElement;

async function mount(element: ReactElement) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  container = document.createElement('form');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(element));
}

function renderRows(authorEditor: ReactElement | null = null, rowsToShow = rows) {
  return mount(<ChecksRows rows={rowsToShow} editing={editing} authorEditor={authorEditor} />);
}

function labels(): string[] {
  return [...document.body.querySelectorAll('button')].map((item) => item.textContent ?? '');
}

function button(text: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll('button')].find(
    (candidate) => candidate.textContent === text,
  );
  if (!found) {
    throw new Error(`No button reads "${text}"`);
  }
  return found;
}

async function click(text: string) {
  await act(async () => button(text).click());
}

function titleInput(): HTMLInputElement {
  const found = container.querySelector<HTMLInputElement>('input[placeholder="Title"]');
  if (!found) {
    throw new Error('The title is not open');
  }
  return found;
}

async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('ChecksRows', () => {
  it('offers Edit on a passing row, Edit authors on a passing author row and the Add wording on a failing one', async () => {
    await renderRows();
    expect(labels().filter((text) => text === 'Edit')).toHaveLength(2);
    expect(labels().filter((text) => text === 'Edit authors')).toHaveLength(1);
    expect(labels()).toContain('Add abstract');
  });

  it('draws no bordered button, on a row with something missing, a passing row or an open row', async () => {
    await renderRows();
    const bordered = () => [
      ...container.querySelectorAll('button[data-variant="outline"], button.border'),
    ];
    expect(bordered()).toHaveLength(0);
    await click('Add abstract');
    expect(bordered()).toHaveLength(0);
    expect(button('Close').dataset.variant).toBe('ghost');
  });

  it('offers no button on a passing funding row, which has no reader for its awards', async () => {
    await renderRows(null, [rows[3]]);
    expect(labels()).toEqual([]);
  });

  it('turns the open row button into Close and keeps the other rows buttons', async () => {
    await renderRows();
    await click('Add abstract');
    expect(labels().filter((text) => text === 'Close')).toHaveLength(1);
    expect(labels()).not.toContain('Add abstract');
    expect(labels().filter((text) => text === 'Edit')).toHaveLength(2);
    expect(labels().filter((text) => text === 'Edit authors')).toHaveLength(1);
  });

  it('opens a passing row with its stored value', async () => {
    await renderRows();
    await click('Edit');
    expect(titleInput().value).toBe('A careful note-taking strategy');
  });

  it('posts nothing from an opened row until it is edited', async () => {
    await renderRows();
    await click('Edit');
    expect(new FormData(container).has('check:title')).toBe(false);
    await type(titleInput(), 'A new title');
    expect(new FormData(container).get('check:title')).toBe('A new title');
  });

  it('prechecks the stored license and leaves it unposted until the author changes it', async () => {
    await renderRows(null, [rows[2]]);
    await click('Edit');
    expect(container.querySelector('[role="radio"][aria-checked="true"]')).not.toBeNull();
    expect(new FormData(container).has('check:license')).toBe(false);
  });

  it('saves a typed statement over a stored "nothing to declare"', async () => {
    const declared = {
      ...editing,
      values: { ...editing.values, competingInterests: 'Nothing to declare.' },
    };
    await mount(
      <ChecksRows
        rows={[
          {
            id: 'competing-interests-exist',
            label: 'Competing interests',
            value: 'Nothing to declare.',
            issues: [],
          },
        ]}
        editing={declared}
        authorEditor={null}
      />,
    );
    await click('Edit');
    const statement = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!statement) {
      throw new Error('No statement field');
    }
    await type(statement, 'The author consults for a reagent supplier.');
    const posted = new FormData(container);
    expect(posted.get('check:competing-interests')).toBe(
      'The author consults for a reagent supplier.',
    );
    expect(posted.has('check:no-competing-interests')).toBe(false);
  });

  it('starts a stored "nothing to declare" ticked and unticks it once a statement is typed', async () => {
    const declared = {
      ...editing,
      values: { ...editing.values, competingInterests: 'Nothing to declare.' },
    };
    await mount(
      <ChecksRows
        rows={[
          {
            id: 'competing-interests-exist',
            label: 'Competing interests',
            value: 'Nothing to declare.',
            issues: [],
          },
        ]}
        editing={declared}
        authorEditor={null}
      />,
    );
    await click('Edit');
    const noneBox = () => container.querySelector('[role="checkbox"]');
    expect(noneBox()?.getAttribute('aria-checked')).toBe('true');
    const statement = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!statement) {
      throw new Error('No statement field');
    }
    expect(statement.value).toBe('');
    await type(statement, 'The author consults for a reagent supplier.');
    expect(noneBox()?.getAttribute('aria-checked')).toBe('false');
  });

  it('shows the save bar only once something was edited', async () => {
    await renderRows();
    await click('Edit');
    expect(labels()).not.toContain('Save');
    expect(container.textContent).not.toContain('Unsaved changes');
    await type(titleInput(), 'A new title');
    expect(container.textContent).toContain('Unsaved changes');
    expect(labels()).toEqual(expect.arrayContaining(['Cancel', 'Save']));
    expect(button('Save').getAttribute('value')).toBe('save');
  });

  it('puts the saved value back on Cancel and keeps the row open', async () => {
    await renderRows();
    await click('Edit');
    await type(titleInput(), 'A new title');
    await click('Cancel');
    expect(titleInput().value).toBe('A careful note-taking strategy');
    expect(container.textContent).not.toContain('Unsaved changes');
    expect(labels()).toContain('Close');
  });

  it('switches to another row without asking when nothing was edited', async () => {
    await renderRows();
    await click('Edit');
    await click('Add abstract');
    expect(document.body.textContent).not.toContain('Discard your changes');
    expect(container.querySelector('textarea[placeholder="Abstract"]')).not.toBeNull();
    expect(container.querySelector('input[placeholder="Title"]')).toBeNull();
  });

  it('asks before switching away from edits, and Keep editing stays', async () => {
    await renderRows();
    await click('Edit');
    await type(titleInput(), 'A new title');
    await click('Add abstract');
    expect(document.body.textContent).toContain('Discard your changes to Title?');
    await click('Keep editing');
    expect(document.body.textContent).not.toContain('Discard your changes');
    expect(titleInput().value).toBe('A new title');
  });

  it('switches and drops the edits on Discard', async () => {
    await renderRows();
    await click('Edit');
    await type(titleInput(), 'A new title');
    await click('Add abstract');
    await click('Discard');
    expect(container.querySelector('textarea[placeholder="Abstract"]')).not.toBeNull();
    expect(container.querySelector('input[placeholder="Title"]')).toBeNull();
    expect(container.textContent).not.toContain('Unsaved changes');
  });

  it('asks before closing a row with edits', async () => {
    await renderRows();
    await click('Edit');
    await type(titleInput(), 'A new title');
    await click('Close');
    expect(document.body.textContent).toContain('Discard your changes to Title?');
    await click('Discard');
    expect(container.querySelector('input[placeholder="Title"]')).toBeNull();
  });

  it('closes a clean row on Close', async () => {
    await renderRows();
    await click('Edit');
    await click('Close');
    expect(container.querySelector('input[placeholder="Title"]')).toBeNull();
  });

  it('keeps Enter in a field from submitting the form while the row is clean', async () => {
    await renderRows();
    await click('Edit');
    const submitted = vi.fn((event: Event) => event.preventDefault());
    container.addEventListener('submit', submitted);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    await act(async () => titleInput().dispatchEvent(enter));
    expect(enter.defaultPrevented).toBe(true);
    expect(submitted).not.toHaveBeenCalled();
  });

  it('submits through the row Save when Enter is pressed in an edited row', async () => {
    await renderRows();
    await click('Edit');
    await type(titleInput(), 'A new title');
    const requestSubmit = vi.spyOn(container, 'requestSubmit').mockImplementation(() => {});
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    await act(async () => titleInput().dispatchEvent(enter));
    expect(requestSubmit).toHaveBeenCalledWith(button('Save'));
  });

  it('marks the row edited when an author editor reports a change', async () => {
    function Editor() {
      const onEdit = useChecksRowEdit();
      return (
        <button type="button" onClick={onEdit}>
          Change authors
        </button>
      );
    }
    await renderRows(<Editor />, [rows[4]]);
    await click('Edit authors');
    expect(container.textContent).not.toContain('Unsaved changes');
    await click('Change authors');
    expect(container.textContent).toContain('Unsaved changes');
  });

  describe('with the four author checks', () => {
    const noCorresponding: ChecksRow[] = [
      authorRows[0],
      authorRows[1],
      {
        ...authorRows[2],
        value: '',
        issues: [{ message: 'No corresponding author has an email' }],
      },
      authorRows[3],
    ];
    const noOrcid: ChecksRow[] = [
      ...authorRows.slice(0, 3),
      { ...authorRows[3], value: '', issues: [{ message: 'Rivera has no ORCID' }] },
    ];

    function groupStatus(): string | null {
      return (
        container.querySelector('li')?.querySelector('[role="img"]')?.getAttribute('aria-label') ??
        null
      );
    }

    it('shows one Authors row with one Edit authors button', async () => {
      await renderRows(null, [rows[0], ...authorRows, rows[1]]);
      const items = [...container.querySelectorAll('li')];
      expect(items).toHaveLength(3);
      expect(items[1].textContent).toContain('Authors');
      expect(labels().filter((text) => text === 'Edit authors')).toHaveLength(1);
      expect(button('Edit authors').dataset.variant).toBe('ghost');
    });

    it('lists each check with its status, label and finding', async () => {
      await renderRows(null, noCorresponding);
      const text = container.textContent ?? '';
      expect(text).toContain('Rivera, Okafor, +1 more authors');
      expect(text).toContain('Affiliations');
      expect(text).toContain('No corresponding author has an email');
      expect(text).toContain('ORCID');
      expect(container.querySelectorAll('li [role="img"]')).toHaveLength(5);
    });

    it('is missing when Corresponding author fails', async () => {
      await renderRows(null, noCorresponding);
      expect(groupStatus()).toBe('Missing');
    });

    it('is recommended, without the badge, when only ORCID fails', async () => {
      await renderRows(null, noOrcid);
      expect(groupStatus()).toBe('Recommended');
      expect(container.textContent).not.toContain('Recommended');
    });

    it('passes when every check passes', async () => {
      await renderRows(null, authorRows);
      expect(groupStatus()).toBe('Passed');
    });

    it('opens the author editor under the group and asks about Authors on discard', async () => {
      function Editor() {
        const onEdit = useChecksRowEdit();
        return (
          <button type="button" onClick={onEdit}>
            Change authors
          </button>
        );
      }
      await renderRows(<Editor />, [...authorRows, rows[1]]);
      await click('Edit authors');
      const item = container.querySelector('li');
      expect(item?.textContent).toContain('Change authors');
      expect(labels()).toContain('Close');
      await click('Change authors');
      await click('Add abstract');
      expect(document.body.textContent).toContain('Discard your changes to Authors?');
    });
  });
});
