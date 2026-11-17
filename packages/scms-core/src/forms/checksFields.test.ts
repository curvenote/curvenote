// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  CHECKS_FIELD,
  missingFunderError,
  postedAuthorMetadata,
  postedWorkFields,
} from './checksFields.js';
import type { ChecksChoices } from './schema.js';

const choices: ChecksChoices = {
  licenses: [{ id: 'CC-BY-4.0', label: 'CC BY 4.0' }],
  noFunding: 'Unfunded.',
  noCompetingInterests: 'Nothing to declare.',
};

function formOf(entries: Record<string, string>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(entries)) {
    form.set(name, value);
  }
  return form;
}

function fundingForm(rows: [string, string][]): FormData {
  const form = new FormData();
  for (const [funder, award] of rows) {
    form.append(CHECKS_FIELD.funder, funder);
    form.append(CHECKS_FIELD.award, award);
  }
  return form;
}

describe('postedWorkFields', () => {
  it('leaves out every field that was not posted', () => {
    const form = formOf({ [CHECKS_FIELD.abstract]: 'Gardeners take notes.' });
    expect(postedWorkFields(choices, form)).toEqual({ abstract: 'Gardeners take notes.' });
  });

  it('reads each filled field and leaves out the empty ones', () => {
    const form = formOf({
      intent: 'save',
      [CHECKS_FIELD.abstract]: 'Gardeners take notes.',
      [CHECKS_FIELD.phone]: '',
      [CHECKS_FIELD.license]: 'CC-BY-4.0',
    });
    expect(postedWorkFields(choices, form)).toEqual({
      abstract: 'Gardeners take notes.',
      license: 'CC-BY-4.0',
    });
  });

  it('saves no license the step does not list', () => {
    const form = formOf({ [CHECKS_FIELD.license]: 'All rights reserved' });
    expect(postedWorkFields(choices, form)).toEqual({});
  });

  it('saves no license when the step lists none', () => {
    const form = formOf({ [CHECKS_FIELD.license]: 'CC-BY-4.0' });
    expect(postedWorkFields({}, form)).toEqual({});
  });

  it("turns the no funding and no competing interests boxes into the step's statements", () => {
    const form = formOf({
      [CHECKS_FIELD.noFunding]: 'on',
      [CHECKS_FIELD.noCompetingInterests]: 'on',
    });
    expect(postedWorkFields(choices, form)).toEqual({
      funding: 'Unfunded.',
      competingInterests: 'Nothing to declare.',
    });
  });

  it('saves no statement for a box the step does not offer', () => {
    const form = formOf({
      [CHECKS_FIELD.noFunding]: 'on',
      [CHECKS_FIELD.noCompetingInterests]: 'on',
    });
    expect(postedWorkFields({}, form)).toEqual({});
  });

  it('posts each funder with its award number', () => {
    const form = fundingForm([
      ['National Institutes of Health', ' R01-GM123456 '],
      ['Wellcome Trust', ''],
      ['', ''],
    ]);
    expect(postedWorkFields(choices, form)).toEqual({
      awards: [
        { funder: 'National Institutes of Health', award: 'R01-GM123456' },
        { funder: 'Wellcome Trust' },
      ],
    });
  });

  it('leaves the funders out when the no funding box is ticked', () => {
    const form = fundingForm([['National Institutes of Health', 'R01-GM123456']]);
    form.set(CHECKS_FIELD.noFunding, 'on');
    expect(postedWorkFields(choices, form)).toEqual({ funding: 'Unfunded.' });
  });

  it('ignores fields of other steps and of the author editor', () => {
    expect(
      postedWorkFields(choices, formOf({ city: 'Boston', 'answer:category': 'biology' })),
    ).toEqual({});
  });
});

describe('missingFunderError', () => {
  it('names the award that has no funder', () => {
    const form = fundingForm([
      ['Wellcome Trust', ''],
      ['', 'R01-GM123456'],
    ]);
    expect(missingFunderError(form)).toBe('Add the funder of award R01-GM123456');
  });

  it('accepts awards that each have a funder', () => {
    expect(missingFunderError(fundingForm([['Wellcome Trust', '221819']]))).toBeUndefined();
  });

  it('accepts a missing funder once the no funding box is ticked', () => {
    const form = fundingForm([['', 'R01-GM123456']]);
    form.set(CHECKS_FIELD.noFunding, 'on');
    expect(missingFunderError(form)).toBeUndefined();
  });
});

describe('postedAuthorMetadata', () => {
  const wang = {
    id: 'wang',
    name: 'Wang',
    email: 'wang@lab.example.edu',
    affiliationIds: ['aff1'],
  };
  const harvard = {
    id: 'aff1',
    name: 'Harvard Medical School',
    address: '25 Shattuck St',
  };

  it("reads the author editor's authors and affiliations", () => {
    const form = formOf({
      authorMetadata: JSON.stringify({ authors: [wang], affiliations: [harvard] }),
    });
    expect(postedAuthorMetadata(form)).toEqual({ authors: [wang], affiliations: [harvard] });
  });

  it('reads nothing from a payload that is not author metadata', () => {
    expect(postedAuthorMetadata(formOf({ authorMetadata: '{"authors":' }))).toBeUndefined();
    expect(postedAuthorMetadata(formOf({ authorMetadata: '{"authors":[{}]}' }))).toBeUndefined();
  });
});
