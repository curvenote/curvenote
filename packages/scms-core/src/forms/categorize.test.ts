// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import type { CategorizeCollection, CategorizeKind } from './categorize.js';
import { categorizeOptions, checkCategorizeChoice, defaultCategorizeChoice } from './categorize.js';

const article: CategorizeKind = { id: 'article', name: 'article', title: 'Article' };
const shortReport: CategorizeKind = {
  id: 'short-report',
  name: 'short-report',
  title: 'Short report',
};
const siteKinds = [article, shortReport];

const preprints: CategorizeCollection = {
  id: 'preprints',
  name: 'preprints',
  title: 'Preprints',
  open: true,
  kinds: [article],
};
const specialIssue: CategorizeCollection = {
  id: 'special-issue',
  name: 'special-issue',
  title: 'Special issue: Development',
  open: true,
  kinds: [article, shortReport],
};
const archive: CategorizeCollection = {
  id: 'archive',
  name: 'archive',
  title: 'Archive',
  open: false,
  kinds: [article],
};
const noKinds: CategorizeCollection = {
  id: 'letters',
  name: 'letters',
  title: 'Letters',
  open: true,
  kinds: [],
};
const collections = [preprints, specialIssue, archive];

describe('defaultCategorizeChoice', () => {
  it('starts on the first open collection listed and its first kind', () => {
    expect(defaultCategorizeChoice([archive, specialIssue, preprints], siteKinds)).toEqual({
      collectionId: 'special-issue',
      kindId: 'article',
    });
  });

  it('is the choice Categorize shows first', () => {
    const choice = defaultCategorizeChoice(collections, siteKinds);
    const options = categorizeOptions(collections, siteKinds, choice ?? {});
    expect(choice).toEqual({
      collectionId: options.collections[0].id,
      kindId: options.kinds[0].id,
    });
  });

  it("takes the site's first kind for a collection without kinds", () => {
    expect(defaultCategorizeChoice([noKinds], siteKinds)).toEqual({
      collectionId: 'letters',
      kindId: 'article',
    });
  });

  it('is undefined when no open collection has a kind', () => {
    expect(defaultCategorizeChoice([archive], siteKinds)).toBeUndefined();
    expect(defaultCategorizeChoice([noKinds], [])).toBeUndefined();
  });
});

describe('categorizeOptions', () => {
  it('lists open collections only', () => {
    const options = categorizeOptions(collections, siteKinds, {});
    expect(options.collections.map((c) => c.id)).toEqual(['preprints', 'special-issue']);
  });

  it('fixes the kind when the chosen collection accepts one', () => {
    const options = categorizeOptions(collections, siteKinds, { collectionId: 'preprints' });
    expect(options).toMatchObject({ kindFixed: true, kindId: 'article', kinds: [article] });
  });

  it('offers a kind choice when the chosen collection accepts several', () => {
    const options = categorizeOptions(collections, siteKinds, {
      collectionId: 'special-issue',
      kindId: 'short-report',
    });
    expect(options).toMatchObject({
      collectionId: 'special-issue',
      kindFixed: false,
      kindId: 'short-report',
      kinds: [article, shortReport],
    });
  });

  it('drops a choice of a collection that is closed now', () => {
    const options = categorizeOptions(collections, siteKinds, { collectionId: 'archive' });
    expect(options).toMatchObject({ collectionId: undefined, kinds: [] });
  });

  it("offers the site's kinds for a collection without kinds", () => {
    const options = categorizeOptions([noKinds], siteKinds, { collectionId: 'letters' });
    expect(options.kinds).toEqual(siteKinds);
  });
});

describe('checkCategorizeChoice', () => {
  it('accepts an open collection with a kind it accepts', () => {
    expect(
      checkCategorizeChoice(collections, siteKinds, {
        collectionId: 'special-issue',
        kindId: 'short-report',
      }),
    ).toEqual({ ok: true, choice: { collectionId: 'special-issue', kindId: 'short-report' } });
  });

  it('asks for both when the kind is missing', () => {
    expect(checkCategorizeChoice(collections, siteKinds, { collectionId: 'preprints' })).toEqual({
      ok: false,
      message: 'Pick a collection and a submission kind',
    });
  });

  it('refuses a closed collection', () => {
    expect(
      checkCategorizeChoice([{ ...specialIssue, open: false }], siteKinds, {
        collectionId: 'special-issue',
        kindId: 'short-report',
      }),
    ).toEqual({
      ok: false,
      message: 'Special issue: Development is closed now; pick another collection',
    });
  });

  it('refuses an unknown collection', () => {
    expect(
      checkCategorizeChoice(collections, siteKinds, { collectionId: 'nope', kindId: 'article' }),
    ).toEqual({
      ok: false,
      message: 'Pick a collection from the list',
    });
  });

  it('refuses a kind the collection does not accept', () => {
    expect(
      checkCategorizeChoice(collections, siteKinds, {
        collectionId: 'preprints',
        kindId: 'short-report',
      }),
    ).toEqual({
      ok: false,
      message: "Short report isn't accepted in Preprints",
    });
  });
});
