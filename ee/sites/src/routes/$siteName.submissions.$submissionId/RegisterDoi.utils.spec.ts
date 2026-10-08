// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { DepositIssue } from '../../backend/deposit/types.js';
import { describeDoiBlockers } from './RegisterDoi.utils.js';

function issue(code: string, message = `${code} message`): DepositIssue {
  return { severity: 'blocking', code, message } as DepositIssue;
}

describe('describeDoiBlockers', () => {
  const siteSetup = {
    kind: 'setup',
    sentence: 'DOIs are not set up for this site.',
    action: 'Set up DOIs',
  };

  it('shows only the not-eligible sentence when the kind cannot receive DOIs', () => {
    expect(
      describeDoiBlockers([
        issue('missing_title'),
        issue('kind_not_eligible', 'Submissions of kind "Blog" can\'t receive DOIs.'),
      ]),
    ).toEqual({
      kind: 'setup',
      sentence: 'Submissions of kind "Blog" can\'t receive DOIs.',
      action: 'Open DOI Registration',
    });
  });

  const openSetup = { kind: 'setup', action: 'Open DOI Registration' };

  it('sends a missing journal to the journal setup, hiding submission fixes', () => {
    expect(describeDoiBlockers([issue('missing_title'), issue('journal_not_configured')])).toEqual({
      ...openSetup,
      sentence: 'Set up your journal in DOI Registration to register Journal Articles.',
    });
  });

  it("asks to update a journal DOI that no longer uses the Site's prefix", () => {
    expect(describeDoiBlockers([issue('journal_doi_prefix_mismatch')])).toEqual({
      ...openSetup,
      sentence:
        "Your journal DOI doesn't use this Site's DOI prefix. Update it in DOI Registration to register Journal Articles.",
    });
  });

  it('sends a Site without a domain to Curvenote support', () => {
    expect(describeDoiBlockers([issue('missing_title'), issue('site_url_missing')])).toEqual({
      kind: 'support',
      sentence: "DOIs need a domain for this Site, and it doesn't have one yet.",
    });
  });

  it('asks for the journal before the domain', () => {
    expect(
      describeDoiBlockers([issue('site_url_missing'), issue('journal_not_configured')]),
    ).toMatchObject({ kind: 'setup', action: 'Open DOI Registration' });
  });

  it('asks for kind eligibility before the journal', () => {
    expect(
      describeDoiBlockers([
        issue('journal_not_configured'),
        issue('kind_not_eligible', 'Not eligible.'),
      ]),
    ).toMatchObject({ sentence: 'Not eligible.' });
  });

  it('asks for site setup before kind eligibility', () => {
    expect(describeDoiBlockers([issue('kind_not_eligible'), issue('site_not_active')])).toEqual(
      siteSetup,
    );
  });

  it('shows only the site setup when the site is not active', () => {
    expect(
      describeDoiBlockers([
        issue('missing_title'),
        issue('site_not_active'),
        issue('missing_date'),
      ]),
    ).toEqual(siteSetup);
  });

  it('joins missing fields into one sentence', () => {
    expect(describeDoiBlockers([issue('missing_date'), issue('missing_title')])).toEqual({
      kind: 'submission',
      sentences: ['Add a publication date and a title to register a DOI.'],
    });
  });

  it('asks for a single missing field', () => {
    expect(describeDoiBlockers([issue('missing_title')])).toEqual({
      kind: 'submission',
      sentences: ['Add a title to register a DOI.'],
    });
  });

  it('collapses the content-missing codes into one sentence after the fields', () => {
    expect(
      describeDoiBlockers([issue('no_cdn'), issue('no_page'), issue('missing_title')]),
    ).toEqual({
      kind: 'submission',
      sentences: [
        'Add a title to register a DOI.',
        'Published content not found. Publish the submission again to register a DOI.',
      ],
    });
  });

  it("falls back to the mapper's message for unknown codes", () => {
    expect(describeDoiBlockers([issue('something_new', 'Something is off.')])).toEqual({
      kind: 'submission',
      sentences: ['Something is off.'],
    });
  });
});
