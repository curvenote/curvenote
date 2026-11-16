// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthorTypes } from './AuthorTypes.js';
import type { AuthorAnswers, SummaryAuthor } from './AuthorTypes.utils.js';

function render(authors: SummaryAuthor[], answers: AuthorAnswers = {}) {
  return renderToStaticMarkup(
    <AuthorTypes authors={authors} answers={answers} onAnswer={() => {}} />,
  );
}

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

function hasButtons(html: string, name: string): boolean {
  return html.includes(`aria-label="Register ${name} as"`);
}

const anaRuiz: SummaryAuthor = {
  name: 'Ana Ruiz',
  orcid: '0000-0002-1825-0097',
  type: 'PERSON',
  decidedBy: 'orcid',
};
const rowanEllis: SummaryAuthor = {
  name: 'Rowan Ellis',
  type: 'PERSON',
  decidedBy: 'site',
  nameSplit: { given: 'Rowan', family: 'Ellis' },
};
const countAllPebbles: SummaryAuthor = {
  name: 'Count All Pebbles',
  type: null,
  decidedBy: null,
  nameSplit: { given: 'Count All', family: 'Pebbles' },
};

describe('AuthorTypes', () => {
  it('asks only the authors still to decide, and folds the rest under how they were set', () => {
    const html = render([anaRuiz, rowanEllis, countAllPebbles]);
    expect(hasButtons(html, 'Count All Pebbles')).toBe(true);
    expect(text(html)).not.toContain('Ana Ruiz');
    expect(text(html)).toContain('2 more authors are already set 1 ORCID 1 Saved');
  });

  it('says above the questions how many authors still need a check', () => {
    const html = render([anaRuiz, countAllPebbles, { ...countAllPebbles, name: 'Kai Moreno' }]);
    expect(text(html)).toContain(
      '2 authors need a quick check: is each one a person or an organization?',
    );
  });

  it('counts down as authors are answered, and goes once none is left', () => {
    const twoAsked = [countAllPebbles, { ...countAllPebbles, name: 'Kai Moreno' }];
    expect(text(render(twoAsked, { 'Kai Moreno': 'PERSON' }))).toContain(
      '1 author needs a quick check: is it a person or an organization?',
    );
    expect(
      text(render(twoAsked, { 'Kai Moreno': 'PERSON', 'Count All Pebbles': 'PERSON' })),
    ).not.toContain('quick check');
  });

  it('keeps an answered author with the questions, so the list does not move', () => {
    const html = render([anaRuiz, countAllPebbles], { 'Count All Pebbles': 'PERSON' });
    expect(hasButtons(html, 'Count All Pebbles')).toBe(true);
    expect(text(html)).toContain('1 more author is already set');
  });

  it('folds every author when none needs an answer', () => {
    const html = render([anaRuiz, rowanEllis]);
    expect(text(html)).toContain('All 2 authors are set');
    expect(text(html)).not.toContain('more');
  });

  it('explains a split once, for the names it can see', () => {
    const html = render([rowanEllis, countAllPebbles, { ...countAllPebbles, name: 'Kai Moreno' }], {
      'Count All Pebbles': 'PERSON',
      'Kai Moreno': 'PERSON',
    });
    expect(text(html).match(/set the name parts in the source/g)).toHaveLength(1);
  });

  it('leaves the split explained out while the only split names are folded', () => {
    expect(text(render([rowanEllis, countAllPebbles]))).not.toContain('set the name parts');
  });
});
