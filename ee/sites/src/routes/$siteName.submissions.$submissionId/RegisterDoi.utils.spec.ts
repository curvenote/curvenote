// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { DoiReadiness, EnableKindOption } from '../../backend/deposit/readiness.server.js';
import type { DepositIssue } from '../../backend/deposit/types.js';
import {
  describeDoiBlockers,
  registrableReadiness,
  siteNeedsDoiSetup,
} from './RegisterDoi.utils.js';

function issue(code: string, message = `${code} message`): DepositIssue {
  return { severity: 'blocking', code, message } as DepositIssue;
}

describe('siteNeedsDoiSetup', () => {
  it('is true when the site is not active', () => {
    expect(siteNeedsDoiSetup([issue('missing_title'), issue('site_not_active')])).toBe(true);
  });

  it('is false for a journal setup problem', () => {
    expect(siteNeedsDoiSetup([issue('journal_not_configured')])).toBe(false);
  });
});

describe('describeDoiBlockers', () => {
  const siteSetup = {
    kind: 'site_setup',
    sentence: 'DOIs aren’t set up for this site yet.',
    action: 'Set up DOIs for this site (one-time)',
  };

  const askAdmin = {
    kind: 'admin',
    sentence: 'Ask a site admin to turn on DOIs for this kind.',
  };

  it('asks for a site admin, and nothing else, when the kind cannot receive DOIs', () => {
    expect(
      describeDoiBlockers([
        issue('missing_title'),
        issue('kind_not_eligible', 'Submissions of kind "Blog" can\'t receive DOIs.'),
      ]),
    ).toEqual(askAdmin);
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
    ).toEqual(askAdmin);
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

  it('says the work has no web version instead of asking to publish again', () => {
    expect(describeDoiBlockers([issue('no_web_version')])).toEqual({
      kind: 'submission',
      sentences: ["This work has no web version, so it can't get a DOI until one is built."],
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

const ready: Extract<DoiReadiness, { kind: 'ready' }> = {
  kind: 'ready',
  prefix: '10.62329',
  warnings: [],
  summary: {
    contentType: 'PREPRINT',
    title: 'A paper',
    date: '2026-10-01',
    authors: [],
    hasAbstract: false,
    citationCount: 0,
  },
};

const blockedJournalArticle: EnableKindOption = {
  contentType: 'JOURNAL_ARTICLE',
  readiness: {
    kind: 'blocked',
    issues: [{ severity: 'blocking', code: 'journal_doi_prefix_mismatch', message: '' }],
  },
};

function enableKind(options: EnableKindOption[]): DoiReadiness {
  return { kind: 'enable_kind', kindTitle: 'Post', options };
}

describe('registrableReadiness', () => {
  it('returns a ready work', () => {
    expect(registrableReadiness(ready, true)).toBe(ready);
  });

  it('returns a kind that can be turned on with a ready type', () => {
    const readiness = enableKind([
      { contentType: 'PREPRINT', readiness: ready },
      blockedJournalArticle,
    ]);
    expect(registrableReadiness(readiness, true)).toBe(readiness);
  });

  it('returns nothing when no type for the kind is ready', () => {
    expect(registrableReadiness(enableKind([blockedJournalArticle]), true)).toBeNull();
  });

  it('returns nothing to people who cannot register', () => {
    expect(registrableReadiness(ready, false)).toBeNull();
  });

  it('returns nothing in every other state', () => {
    const others: DoiReadiness[] = [
      { kind: 'blocked', issues: [] },
      { kind: 'not_published' },
      { kind: 'rejected' },
      { kind: 'unsupported_workflow' },
      { kind: 'not_configured' },
      { kind: 'unavailable' },
    ];
    for (const readiness of others) {
      expect(registrableReadiness(readiness, true)).toBeNull();
    }
  });
});
