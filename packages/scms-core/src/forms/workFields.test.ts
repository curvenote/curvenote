// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { readWorkFields } from './workFields.js';

const title = 'A careful note-taking strategy for small garden projects';
const wang = {
  name: 'Wang',
  email: 'wang@lab.example.edu',
  phone: '+1 617 555 0100',
  corresponding: true,
  affiliations: ['aff1'],
};
const harvard = { id: 'aff1', name: 'Harvard Medical School' };

const validatedMyst = {
  title,
  authors: [wang],
  affiliations: [harvard],
  parts: {
    abstract: ['Gardeners take notes.', 'Notes keep plants happy.'],
    competing_interests: ['Nothing to declare.'],
  },
  funding: [{ statement: 'Unfunded.' }],
  license: { content: { id: 'CC-BY-4.0', name: 'Creative Commons Attribution 4.0' } },
};

describe('readWorkFields', () => {
  it('reads every field of a validated MyST record', () => {
    expect(
      readWorkFields({
        title,
        authors: ['Wang'],
        author_details: [wang],
        metadata: { 'frontmatter.myst': validatedMyst },
      }),
    ).toEqual({
      title,
      authors: [wang],
      affiliations: [harvard],
      abstract: 'Gardeners take notes.\n\nNotes keep plants happy.',
      funding: [{ statement: 'Unfunded.' }],
      license: 'CC-BY-4.0',
      competingInterests: 'Nothing to declare.',
    });
  });

  it('reads nothing but the columns when there is no MyST record', () => {
    expect(
      readWorkFields({ title, authors: ['Wang', 'Zhu'], author_details: [], metadata: {} }),
    ).toEqual({
      title,
      authors: [{ name: 'Wang' }, { name: 'Zhu' }],
      affiliations: [],
      funding: [],
    });
  });

  it('prefers the title and authors columns, which the upload page and the CLI update alone', () => {
    const fields = readWorkFields({
      title: 'Edited title',
      authors: ['Zhu'],
      author_details: [{ name: 'Zhu' }],
      metadata: { 'frontmatter.myst': validatedMyst },
    });
    expect(fields).toMatchObject({ title: 'Edited title', authors: [{ name: 'Zhu' }] });
  });

  it('falls back to the MyST title and authors when the columns are empty', () => {
    const fields = readWorkFields({
      title: '',
      authors: [],
      author_details: [],
      metadata: { 'frontmatter.myst': validatedMyst },
    });
    expect(fields).toMatchObject({ title, authors: [wang] });
  });

  it('reads the raw keys MyST validation would move or expand', () => {
    const fields = readWorkFields({
      title,
      authors: [],
      author_details: [],
      metadata: {
        'frontmatter.myst': {
          abstract: 'Gardeners take notes.',
          funding: { statement: 'NIH R01-GM12345' },
          license: 'CC-BY-4.0',
        },
      },
    });
    expect(fields).toMatchObject({
      abstract: 'Gardeners take notes.',
      funding: [{ statement: 'NIH R01-GM12345' }],
      license: 'CC-BY-4.0',
    });
  });

  it('drops values of the wrong type instead of failing the read', () => {
    const fields = readWorkFields({
      title,
      authors: [],
      author_details: [],
      metadata: {
        'frontmatter.myst': {
          affiliations: [{ id: 'aff1', name: 42 }, 'aff2'],
          parts: { abstract: 7 },
          funding: [null],
          license: { content: {} },
        },
      },
    });
    expect(fields).toEqual({
      title,
      authors: [],
      affiliations: [{ id: 'aff1' }],
      funding: [],
    });
  });
});
