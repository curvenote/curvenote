// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { checksEditing } from './checksEditing.js';

const wang = {
  id: 'wang',
  name: 'Wang',
  email: 'wang@lab.example.edu',
  corresponding: true,
  affiliations: ['aff1'],
};
const harvard = { id: 'aff1', name: 'Harvard Medical School', city: 'Boston' };

describe('checksEditing', () => {
  it("gives the author editor's value and the contact author's name", () => {
    const editing = checksEditing({
      title: 'A careful note-taking strategy',
      authors: ['Wang'],
      author_details: [wang],
      metadata: { 'frontmatter.myst': { authors: [wang], affiliations: [harvard] } },
    });
    expect(editing).toEqual({
      authorMetadata: {
        authors: [
          {
            id: 'wang',
            name: 'Wang',
            email: 'wang@lab.example.edu',
            corresponding: true,
            orcid: undefined,
            affiliationIds: ['aff1'],
          },
        ],
        affiliations: [{ id: 'aff1', name: 'Harvard Medical School', city: 'Boston' }],
      },
      contactName: 'Wang',
      values: {
        title: 'A careful note-taking strategy',
        abstract: undefined,
        competingInterests: undefined,
        license: undefined,
        phone: undefined,
      },
    });
  });

  it('gives the editor the author details when MyST has no authors, as the checks read them', () => {
    const editing = checksEditing({
      title: '',
      authors: ['Wang'],
      author_details: [wang],
      metadata: {},
    });
    expect(editing.authorMetadata.authors.map(({ name }) => name)).toEqual(['Wang']);
  });

  it('gives no contact when no author has an email', () => {
    const editing = checksEditing({
      title: '',
      authors: ['Wang'],
      author_details: [],
      metadata: {},
    });
    expect(editing.contactName).toBeUndefined();
  });

  it('gives the stored text of the rows and the contact author phone', () => {
    const editing = checksEditing({
      title: 'A careful note-taking strategy',
      authors: ['Wang'],
      author_details: [{ ...wang, phone: '+1 555 0100' }],
      metadata: {
        'frontmatter.myst': {
          abstract: 'Gardeners swap new tips.',
          license: { content: 'CC-BY-4.0' },
          parts: { competing_interests: 'None declared.' },
        },
      },
    });
    expect(editing.values).toEqual({
      title: 'A careful note-taking strategy',
      abstract: 'Gardeners swap new tips.',
      competingInterests: 'None declared.',
      license: 'CC-BY-4.0',
      phone: '+1 555 0100',
    });
  });
});
