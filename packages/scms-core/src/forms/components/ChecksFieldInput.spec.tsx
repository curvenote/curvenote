// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ChecksEditing } from '../checksEditing.js';
import { ChecksFieldInput } from './ChecksFieldInput.js';
import { postedForm, renderedForm } from './test/postedForm.js';

const editing: ChecksEditing = {
  authorMetadata: { authors: [], affiliations: [] },
  contactName: 'Wang',
  choices: {
    licenses: [
      { id: 'CC-BY-4.0', label: 'CC BY 4.0' },
      { id: 'site-only', label: 'Site use only' },
    ],
    noFunding: 'Unfunded.',
    noCompetingInterests: 'Nothing to declare.',
  },
};

function render(rowId: string, rowEditing = editing) {
  return renderToStaticMarkup(<ChecksFieldInput rowId={rowId} editing={rowEditing} />);
}

describe('ChecksFieldInput', () => {
  it('asks for the phone number of the corresponding author', () => {
    expect(render('authors-corresponding-phone')).toContain('Phone number of Wang');
  });

  it('asks for no phone while there is no corresponding author', () => {
    const noContact = { authorMetadata: editing.authorMetadata };
    expect(render('authors-corresponding-phone', noContact)).toBe('');
  });

  it('posts the no funding box once the author ticks it', async () => {
    const posted = await postedForm(
      <ChecksFieldInput rowId="funding-exists" editing={editing} />,
      'Unfunded.',
    );
    expect(posted.get('check:no-funding')).toBe('on');
  });

  it('offers no no-funding box when the step has no statement for it', () => {
    const html = render('funding-exists', { ...editing, choices: {} });
    expect(html).not.toContain('check:no-funding');
  });

  it("posts the no competing interests box with the step's statement as its label", async () => {
    const posted = await postedForm(
      <ChecksFieldInput rowId="competing-interests-exist" editing={editing} />,
      'Nothing to declare.',
    );
    expect(posted.get('check:no-competing-interests')).toBe('on');
  });

  it('marks the funding fields as TODO', () => {
    const html = render('funding-exists');
    expect(html).toContain('TODO');
    expect(html).toContain('Funding fields are still to be confirmed');
  });

  it('adds another funder row', async () => {
    const { form } = await renderedForm(
      <ChecksFieldInput rowId="funding-exists" editing={editing} />,
      'Add another funder',
    );
    expect(form.querySelectorAll('input[name="check:funder"]')).toHaveLength(2);
    expect(form.querySelectorAll('input[name="check:award"]')).toHaveLength(2);
  });

  it('posts the license the author picks', async () => {
    const posted = await postedForm(
      <ChecksFieldInput rowId="license-exists" editing={editing} />,
      'CC BY 4.0',
    );
    expect(posted.get('check:license')).toBe('CC-BY-4.0');
  });

  it('offers no license choice when the step lists none', () => {
    expect(render('license-exists', { ...editing, choices: {} })).toBe('');
  });

  it('leaves the author rows to the author editor', () => {
    expect(render('authors-exist')).toBe('');
    expect(render('authors-have-affiliations')).toBe('');
  });
});
