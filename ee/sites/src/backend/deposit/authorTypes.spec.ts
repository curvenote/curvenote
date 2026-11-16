// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { normalizeAuthorName, resolveAuthorType } from './authorTypes.js';
import type { SavedAuthor } from './authorTypes.js';

function saved(name: string, type: SavedAuthor['type']): SavedAuthor {
  return { name, normalizedName: normalizeAuthorName(name), type };
}

describe('normalizeAuthorName', () => {
  it.each([['n.orth'], ['N.Orth'], ['n orth'], ['north'], [' n-orth ']])(
    'reads %j as the same name as n.orth',
    (name) => {
      expect(normalizeAuthorName(name)).toBe(normalizeAuthorName('n.orth'));
    },
  );

  it('keeps letters outside ASCII', () => {
    expect(normalizeAuthorName('José Núñez')).not.toBe(normalizeAuthorName('Jose Nunez'));
  });
});

describe('resolveAuthorType', () => {
  const site = [saved('n.orth', 'ORGANIZATION'), saved('Sam Patel', 'PERSON')];

  it('takes collaboration: true from the source over what the site saved', () => {
    expect(resolveAuthorType({ name: 'Sam Patel', collaboration: true }, site)).toEqual({
      type: 'ORGANIZATION',
      decidedBy: 'source',
    });
  });

  it('registers an author with an ORCID as a person without asking', () => {
    expect(resolveAuthorType({ name: 'n.orth', orcid: '0000-0002-1825-0097' }, site)).toEqual({
      type: 'PERSON',
      decidedBy: 'orcid',
    });
  });

  it('uses the type saved for the same spelling', () => {
    expect(resolveAuthorType({ name: 'n.orth' }, site)).toEqual({
      type: 'ORGANIZATION',
      decidedBy: 'site',
    });
  });

  it('suggests the type saved for a similar spelling, naming it', () => {
    expect(resolveAuthorType({ name: 'n orth' }, site)).toEqual({
      type: 'ORGANIZATION',
      decidedBy: 'similar',
      savedAs: 'n.orth',
    });
  });

  it('suggests nothing when similar spellings were saved as different types', () => {
    const mixed = [...site, saved('N. Orth', 'PERSON')];
    expect(resolveAuthorType({ name: 'north' }, mixed)).toEqual({ type: null, decidedBy: null });
  });

  it('asks when the site has never seen the name', () => {
    expect(resolveAuthorType({ name: 'Count All Pebbles' }, site)).toEqual({
      type: null,
      decidedBy: null,
    });
  });
});
