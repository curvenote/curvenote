// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { checksRows, missingChecks, passedChecks, type ChecksRow } from './checks.js';
import type { WorkFields } from './workFields.js';

const title = 'A careful note-taking strategy for small garden projects';
const wang = {
  name: 'Wang',
  email: 'wang@lab.example.edu',
  phone: '+1 617 555 0100',
  affiliations: ['aff1'],
};
const zhu = { name: 'Zhu', affiliations: ['aff1'] };
const harvard = { id: 'aff1', name: 'Harvard Medical School' };

const complete: WorkFields = {
  title,
  authors: [wang, zhu],
  affiliations: [harvard],
  abstract: 'Gardeners take notes.',
  funding: [{ statement: 'Unfunded.' }],
  license: 'CC-BY-4.0',
  competingInterests: 'Nothing to declare.',
};

const docxUpload: WorkFields = { title, authors: [zhu], affiliations: [], funding: [] };

const kindChecks = [
  'title-exists',
  'abstract-exists',
  'authors-exist',
  'authors-have-affiliations',
  'authors-corresponding',
  'authors-corresponding-phone',
  'funding-exists',
  'license-exists',
  'competing-interests-exist',
].map((id) => ({ id }));

function row(work: WorkFields, id: string) {
  return checksRows(work, [{ id }])[0];
}

describe('checksRows', () => {
  it('shows a row per listed check, in the list order', () => {
    expect(checksRows(complete, kindChecks).map(({ label }) => label)).toEqual([
      'Title',
      'Abstract',
      'Authors',
      'Affiliations',
      'Corresponding author',
      'Phone',
      'Funding',
      'License',
      'Competing interests',
    ]);
  });

  it('passes every row of a work with all the fields', () => {
    expect(checksRows(complete, kindChecks).flatMap(({ issues }) => issues)).toEqual([]);
  });

  it('skips a listed check the step cannot run from stored fields', () => {
    expect(checksRows(complete, [{ id: 'links-resolve' }, { id: 'title-exists' }])).toHaveLength(1);
  });

  it('shows what was found', () => {
    expect(
      Object.fromEntries(checksRows(complete, kindChecks).map(({ id, value }) => [id, value])),
    ).toEqual({
      'title-exists': title,
      'abstract-exists': 'Gardeners take notes.',
      'authors-exist': 'Wang, Zhu',
      'authors-have-affiliations': 'Harvard Medical School',
      'authors-corresponding': 'Wang <wang@lab.example.edu>',
      'authors-corresponding-phone': '+1 617 555 0100',
      'funding-exists': 'Unfunded.',
      'license-exists': 'CC-BY-4.0',
      'competing-interests-exist': 'Nothing to declare.',
    });
  });

  it('shows an abstract shortened to a line', () => {
    expect(row({ ...complete, abstract: 'a'.repeat(200) }, 'abstract-exists').value).toHaveLength(
      123,
    );
  });

  it('shows the number of awards when funding has no statement', () => {
    const funding = [{ awards: [{ id: 'R01-GM12345' }, { id: 'R01-GM67890' }] }];
    expect(row({ ...complete, funding }, 'funding-exists').value).toBe('2 awards');
  });

  it('marks missing what a DOCX upload does not store yet', () => {
    const missing = checksRows(docxUpload, kindChecks)
      .filter(({ issues }) => issues.length > 0)
      .map(({ id }) => id);
    expect(missing).toEqual([
      'abstract-exists',
      'authors-corresponding',
      'authors-corresponding-phone',
      'funding-exists',
      'license-exists',
      'competing-interests-exist',
    ]);
  });

  it('says why a corresponding author row cannot pass without a corresponding author', () => {
    expect(row(docxUpload, 'authors-corresponding-phone').issues).toEqual([
      {
        message: 'No corresponding author found',
        help: 'Add a phone number for the corresponding author',
      },
    ]);
  });

  it('names the marked corresponding author without an email, and does not pick another', () => {
    const li = { name: 'Li', corresponding: true };
    expect(row({ ...complete, authors: [li, wang] }, 'authors-corresponding')).toMatchObject({
      value: 'Li',
      issues: [{ message: 'Li is the corresponding author but has no email' }],
    });
  });

  it('lists every author without an affiliation, with how to fix it', () => {
    expect(
      row(
        { ...complete, authors: [wang, { name: 'Zhu' }, { name: 'Li' }] },
        'authors-have-affiliations',
      ),
    ).toMatchObject({
      issues: [
        { message: 'Zhu does not have an affiliation', help: 'Add an affiliation to each author' },
        { message: 'Li does not have an affiliation', help: 'Add an affiliation to each author' },
      ],
    });
  });
});

describe('missingChecks and passedChecks', () => {
  const rows: ChecksRow[] = [
    { id: 'title', label: 'Title', value: title, issues: [] },
    { id: 'abstract', label: 'Abstract', value: '', issues: [{ message: 'No abstract found' }] },
    { id: 'license', label: 'License', value: '', issues: [{ message: 'No license found' }] },
  ];

  it('lists the rows that still have an issue', () => {
    expect(missingChecks(rows).map(({ id }) => id)).toEqual(['abstract', 'license']);
  });

  it('lists the rows with no issue left', () => {
    expect(passedChecks(rows).map(({ id }) => id)).toEqual(['title']);
  });
});
