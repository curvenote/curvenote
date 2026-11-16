// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthorTypeRow } from './AuthorTypeRow.js';
import type { AuthorAnswers, SummaryAuthor } from './AuthorTypes.utils.js';

function render(author: SummaryAuthor, answers: AuthorAnswers = {}) {
  return renderToStaticMarkup(
    <ul>
      <AuthorTypeRow author={author} answers={answers} onAnswer={() => {}} />
    </ul>,
  );
}

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

function pressed(html: string): string[] {
  return [...html.matchAll(/data-state="on"[^>]*>([^<]+)</g)].map((match) => match[1]);
}

function hasButtons(html: string, name: string): boolean {
  return html.includes(`aria-label="Register ${name} as"`);
}

const rowanEllis: SummaryAuthor = {
  name: 'Rowan Ellis',
  type: 'PERSON',
  decidedBy: 'site',
  nameSplit: { given: 'Rowan', family: 'Ellis' },
};

describe('AuthorTypeRow', () => {
  it('shows an organization set in the source as text, with no buttons', () => {
    const html = render({ name: 'Project Jupyter', type: 'ORGANIZATION', decidedBy: 'source' });
    expect(hasButtons(html, 'Project Jupyter')).toBe(false);
    expect(text(html)).toContain('Organization Source');
  });

  it('shows an author with an ORCID as a person, with no buttons', () => {
    const html = render({
      name: 'Ana Ruiz',
      orcid: '0000-0002-1825-0097',
      type: 'PERSON',
      decidedBy: 'orcid',
    });
    expect(hasButtons(html, 'Ana Ruiz')).toBe(false);
    expect(text(html)).toContain('Person ORCID');
  });

  it('shows the type the site saved, with a Change button instead of the choice', () => {
    const html = render(rowanEllis);
    expect(hasButtons(html, 'Rowan Ellis')).toBe(false);
    expect(text(html)).toContain('Person Saved Change');
  });

  it('asks for an author the site has never seen, with nothing picked', () => {
    const html = render({ name: 'Count All Pebbles', type: null, decidedBy: null });
    expect(hasButtons(html, 'Count All Pebbles')).toBe(true);
    expect(pressed(html)).toEqual([]);
    expect(text(html)).toContain('Person or organization?');
  });

  it('leaves a similar spelling unpicked, with the earlier choice as a hint', () => {
    const html = render({
      name: 'n orth',
      type: 'ORGANIZATION',
      decidedBy: 'similar',
      savedAs: 'n.orth',
    });
    expect(pressed(html)).toEqual([]);
    expect(text(html)).toContain('Last time, “n.orth” was an Organization.');
  });

  it('keeps the choice open once answered, and stops asking', () => {
    const html = render(
      { name: 'Count All Pebbles', type: null, decidedBy: null },
      { 'Count All Pebbles': 'ORGANIZATION' },
    );
    expect(pressed(html)).toEqual(['Organization']);
    expect(text(html)).not.toContain('Person or organization?');
  });

  it('keeps the choice open for a saved author whose type was changed in the dialog', () => {
    const html = render(rowanEllis, { 'Rowan Ellis': 'ORGANIZATION' });
    expect(pressed(html)).toEqual(['Organization']);
  });

  describe('a name split on its last space', () => {
    it('says how a person reaches Crossref', () => {
      expect(text(render(rowanEllis))).toContain('Sent as Ellis, Rowan');
    });

    it('goes once the author is an organization', () => {
      const html = render(rowanEllis, { 'Rowan Ellis': 'ORGANIZATION' });
      expect(text(html)).not.toContain('Sent as');
    });

    it('waits until the author is answered', () => {
      const html = render({ ...rowanEllis, type: null, decidedBy: null });
      expect(text(html)).not.toContain('Sent as');
    });
  });
});
