// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  authorFieldToMystFrontmatter,
  mystFrontmatterToAuthorField,
} from '../components/authors/mystAuthorAdapters.js';
import { readWorkFields, type WorkVersionFields } from './workFields.js';
import { writeWorkFields } from './workFieldsWriter.js';

const title = 'A careful note-taking strategy for small garden projects';
const wang = {
  id: 'wang',
  name: 'Wang',
  email: 'wang@lab.example.edu',
  corresponding: true,
  affiliations: ['aff1'],
};
const zhu = { id: 'zhu', name: 'Zhu', email: 'zhu@lab.example.edu', affiliations: ['aff1'] };
const harvard = { id: 'aff1', name: 'Harvard Medical School', city: 'Boston' };
const contact = { authorIndex: 0 };

function docxUpload(myst: Record<string, unknown> = {}): WorkVersionFields {
  return {
    title,
    authors: ['Wang', 'Zhu'],
    author_details: [wang, zhu],
    metadata: {
      'frontmatter.myst.source': 'docx',
      'frontmatter.myst': { title, authors: [wang, zhu], affiliations: [harvard], ...myst },
    },
  };
}

function mystOf(version: WorkVersionFields) {
  return (version.metadata as { 'frontmatter.myst': Record<string, unknown> })['frontmatter.myst'];
}

describe('writeWorkFields', () => {
  it('returns the record unchanged for an empty change', () => {
    const version = docxUpload();
    expect(writeWorkFields(version, {}, contact)).toEqual(version);
  });

  it('writes the title to the column and to MyST', () => {
    const written = writeWorkFields({ ...docxUpload(), title: '' }, { title: ' New title ' });
    expect(written.title).toBe('New title');
    expect(mystOf(written).title).toBe('New title');
  });

  it('writes the abstract and competing interests as MyST parts, keeping other parts', () => {
    const written = writeWorkFields(docxUpload({ parts: { acknowledgments: ['Thanks'] } }), {
      abstract: 'Gardeners take notes.',
      competingInterests: 'Nothing to declare.',
    });
    expect(mystOf(written)).toMatchObject({
      parts: {
        acknowledgments: ['Thanks'],
        abstract: ['Gardeners take notes.'],
        competing_interests: ['Nothing to declare.'],
      },
    });
    expect(mystOf(written)).not.toHaveProperty('competing_interests');
    expect(readWorkFields(written)).toMatchObject({
      abstract: 'Gardeners take notes.',
      competingInterests: 'Nothing to declare.',
    });
  });

  it('writes a funding statement as the only funding entry', () => {
    const written = writeWorkFields(docxUpload(), { funding: 'Unfunded.' });
    expect(mystOf(written).funding).toEqual([{ statement: 'Unfunded.' }]);
  });

  it('writes each funder as the source of its award, keeping the statement', () => {
    const awards = [
      { funder: 'National Institutes of Health', award: 'R01-GM123456' },
      { funder: 'Wellcome Trust' },
    ];
    const written = writeWorkFields(docxUpload({ funding: { statement: 'Funded by NIH.' } }), {
      awards,
    });
    expect(mystOf(written).funding).toEqual([
      {
        statement: 'Funded by NIH.',
        awards: [
          { id: 'R01-GM123456', sources: [{ name: 'National Institutes of Health' }] },
          { sources: [{ name: 'Wellcome Trust' }] },
        ],
      },
    ]);
  });

  it('adds the funding statement to the first entry, keeping its awards', () => {
    const awards = [{ id: 'R01-GM12345' }];
    const written = writeWorkFields(docxUpload({ funding: { awards } }), { funding: 'NIH' });
    expect(mystOf(written).funding).toEqual([{ awards, statement: 'NIH' }]);
  });

  it('writes the license as an SPDX id', () => {
    const written = writeWorkFields(docxUpload(), { license: 'CC-BY-4.0' });
    expect(mystOf(written).license).toBe('CC-BY-4.0');
    expect(readWorkFields(written).license).toBe('CC-BY-4.0');
  });

  it('writes the phone on the contact author, in MyST and in the author details', () => {
    const written = writeWorkFields(docxUpload(), { phone: '+1 617 555 0100' }, contact);
    const authors = readWorkFields(written).authors;
    expect(authors.map(({ phone }) => phone)).toEqual(['+1 617 555 0100', undefined]);
    expect(written.author_details).toEqual(mystOf(written).authors);
  });

  it('writes the phone on the contact author by position among the authors the checks read', () => {
    const noEmail = { id: 'li', name: 'Li', corresponding: true };
    const version = docxUpload();
    version.author_details = [{ name: ' ' }, wang, noEmail];
    const written = writeWorkFields(version, { phone: '+1 617 555 0100' }, { authorIndex: 1 });
    expect(readWorkFields(written).authors.map(({ name, phone }) => [name, phone])).toEqual([
      ['Wang', undefined],
      ['Li', '+1 617 555 0100'],
    ]);
  });

  it('writes no phone without a contact author', () => {
    const version = docxUpload();
    expect(writeWorkFields(version, { phone: '+1 617 555 0100' })).toEqual(version);
  });

  it('writes authors from the author editor to MyST and both author columns', () => {
    const editor = mystFrontmatterToAuthorField(mystOf(docxUpload()));
    editor.authors[1].corresponding = true;
    const written = writeWorkFields(docxUpload(), { authorMetadata: editor });
    expect(written.authors).toEqual(['Wang', 'Zhu']);
    expect(written.author_details).toEqual(mystOf(written).authors);
    expect(readWorkFields(written).authors[1]).toMatchObject({ name: 'Zhu', corresponding: true });
  });

  it('reads the authors to change from the author details first, as readWorkFields does', () => {
    const version = { ...docxUpload({ authors: [] }) };
    const written = writeWorkFields(version, { phone: '+1 617 555 0100' }, contact);
    expect(readWorkFields(written).authors[0].phone).toBe('+1 617 555 0100');
    expect(mystOf(written).authors).toEqual(written.author_details);
  });

  it("keeps the phone, and affiliation fields the editor doesn't show, when the author editor saves later", () => {
    const filled = writeWorkFields(
      docxUpload({ affiliations: [{ ...harvard, postal_code: '02115' }] }),
      { phone: '+1 617 555 0100' },
      contact,
    );
    const editor = mystFrontmatterToAuthorField(mystOf(filled));
    const saved = authorFieldToMystFrontmatter(editor, mystOf(filled));
    expect(saved.authors?.[0]).toMatchObject({ phone: '+1 617 555 0100' });
    expect(saved.affiliations?.[0]).toMatchObject({ postal_code: '02115' });
  });

  it('keeps other metadata keys and MyST fields', () => {
    const written = writeWorkFields(docxUpload({ keywords: ['plants'] }), { license: 'CC0-1.0' });
    expect(written.metadata).toMatchObject({ 'frontmatter.myst.source': 'docx' });
    expect(mystOf(written)).toMatchObject({ keywords: ['plants'], affiliations: [harvard] });
  });
});
