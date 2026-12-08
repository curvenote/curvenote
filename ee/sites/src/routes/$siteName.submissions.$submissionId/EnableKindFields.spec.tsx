// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a>{children}</a>,
}));

import type { DoiContentType } from '@curvenote/scms-core';
import type { EnableKindOption } from '../../backend/deposit/readiness.server.js';
import {
  canConfirmRegistration,
  chosenType,
  EnableKindFields,
  kindNote,
} from './EnableKindFields.js';

const preprint: EnableKindOption = {
  contentType: 'PREPRINT',
  readiness: {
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
  },
};

const journalArticle: EnableKindOption = {
  contentType: 'JOURNAL_ARTICLE',
  readiness: {
    kind: 'blocked',
    issues: [{ severity: 'blocking', code: 'journal_doi_prefix_mismatch', message: '' }],
  },
};

const options = [preprint, journalArticle];

function render(chosen: DoiContentType | null, setupUrl?: string, offered = options) {
  return renderToStaticMarkup(
    <EnableKindFields
      kindTitle="Post"
      siteTitle="OpenNotes Journal"
      options={offered}
      chosen={chosen}
      onChoose={() => {}}
      authorAnswers={{ answers: {}, onAnswer: () => {} }}
      resolvesTo="https://example.com/articles/a-paper"
      setupUrl={setupUrl}
    />,
  );
}

describe('canConfirmRegistration', () => {
  it('waits for a type to be chosen', () => {
    expect(canConfirmRegistration(options, null)).toBe(false);
  });

  it('allows a ready type', () => {
    expect(canConfirmRegistration(options, 'PREPRINT')).toBe(true);
  });

  it('refuses a blocked type', () => {
    expect(canConfirmRegistration(options, 'JOURNAL_ARTICLE')).toBe(false);
  });
});

describe('chosenType', () => {
  it('waits for a choice when there are several types', () => {
    expect(chosenType(options, null)).toBeNull();
  });

  it('keeps a type that is still offered', () => {
    expect(chosenType(options, 'JOURNAL_ARTICLE')).toBe('JOURNAL_ARTICLE');
  });

  it('takes the only type without asking', () => {
    expect(chosenType([preprint], null)).toBe('PREPRINT');
  });

  it('drops a type the reloaded check no longer offers', () => {
    expect(chosenType([preprint], 'JOURNAL_ARTICLE')).toBe('PREPRINT');
  });
});

describe('EnableKindFields', () => {
  it('says under the select that the kind gets DOIs, before a type is chosen', () => {
    const html = render(null);
    expect(html).toMatch(
      /<\/button>.*Post doesn&#x27;t get DOIs yet\. Registering turns them on for every Post on OpenNotes Journal\./,
    );
    expect(html).toContain('Choose a type to see what Crossref will receive.');
  });

  it('names the chosen type under the select, once, and outside any callout', () => {
    const html = render('PREPRINT');
    const note = 'Registering turns them on, as Preprint, for every Post on OpenNotes Journal.';
    expect(html.split(note)).toHaveLength(2);
    for (const alert of html.split('role="status"').slice(1)) {
      expect(alert).not.toContain('get DOIs yet');
    }
  });

  it('lists where the DOI resolves to as a row, with no versioning policy section', () => {
    const html = render('PREPRINT');
    expect(html).toMatch(
      /Resolves to<\/dt><dd[^>]*><a href="https:\/\/example.com\/articles\/a-paper"/,
    );
    expect(html).not.toContain('Versioning policy');
    expect(html).not.toContain('DOI resolves to');
  });

  it('puts the note under Content type when there is only one type', () => {
    expect(render('PREPRINT', undefined, [preprint])).toMatch(
      /Content type<\/dt><dd[^>]*>Preprint<span[^>]*>Post doesn&#x27;t get DOIs yet\. Registering turns them on, as Preprint, for every Post on OpenNotes Journal\.<\/span>/,
    );
  });

  it("shows why a blocked type can't be registered", () => {
    const html = render('JOURNAL_ARTICLE');
    expect(html).toContain(
      'Your journal DOI doesn&#x27;t use this Site&#x27;s DOI prefix. Update it in DOI Registration to register Journal Articles.',
    );
    expect(html).not.toContain('Choose a type to see what Crossref will receive.');
  });

  it('links a blocked type to DOI Registration', () => {
    expect(render('JOURNAL_ARTICLE', '/app/sites/opennotes/doi')).toContain(
      'Open DOI Registration',
    );
  });
});

describe('kindNote', () => {
  it('names the type once one is chosen', () => {
    expect(
      kindNote({ kindTitle: 'Post', siteTitle: 'OpenNotes Journal', contentType: 'PREPRINT' }),
    ).toBe(
      "Post doesn't get DOIs yet. Registering turns them on, as Preprint, for every Post on OpenNotes Journal.",
    );
  });

  it('leaves the type out before one is chosen', () => {
    expect(kindNote({ kindTitle: 'Post', siteTitle: 'OpenNotes Journal', contentType: null })).toBe(
      "Post doesn't get DOIs yet. Registering turns them on for every Post on OpenNotes Journal.",
    );
  });
});
