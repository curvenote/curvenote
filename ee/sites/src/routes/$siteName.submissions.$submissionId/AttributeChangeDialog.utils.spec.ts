// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  buildAttributeChangeOptions,
  buildKindChangeOptions,
  getFetcherIdleDialogAction,
  getOptimisticNameOrTitle,
  resolveCollectionChangeOutcome,
  resolveKindChangeOutcome,
} from './AttributeChangeDialog.utils.js';

describe('buildAttributeChangeOptions', () => {
  it('uses title when present, otherwise name', () => {
    expect(
      buildAttributeChangeOptions([
        { id: '1', name: 'blog-posts', content: { title: 'Blog Posts' } },
        { id: '2', name: 'articles' },
      ]),
    ).toEqual([
      { id: '2', label: 'articles' },
      { id: '1', label: 'Blog Posts' },
    ]);
  });

  it('sorts options alphabetically by displayed label', () => {
    expect(
      buildAttributeChangeOptions([
        { id: '1', name: 'blog' },
        { id: '2', name: 'papers', content: { title: 'Articles' } },
        { id: '3', name: 'notes', content: { title: 'zeta' } },
      ]),
    ).toEqual([
      { id: '2', label: 'Articles' },
      { id: '1', label: 'blog' },
      { id: '3', label: 'zeta' },
    ]);
  });
});

describe('getOptimisticNameOrTitle', () => {
  it('prefers formData name_or_title over fallbacks', () => {
    const formData = new FormData();
    formData.set('name_or_title', 'From form');

    expect(getOptimisticNameOrTitle(formData, 'Fallback', 'Other')).toBe('From form');
    expect(getOptimisticNameOrTitle(undefined, 'Fallback', 'Other')).toBe('Fallback');
    expect(getOptimisticNameOrTitle(undefined, undefined, 'Other')).toBe('Other');
    expect(getOptimisticNameOrTitle(undefined)).toBeUndefined();
  });
});

describe('resolveCollectionChangeOutcome', () => {
  it('maps fetcher data to outcomes', () => {
    expect(resolveCollectionChangeOutcome(undefined)).toBe('pending');
    expect(resolveCollectionChangeOutcome({ error: 'bad' })).toBe('error');
    expect(resolveCollectionChangeOutcome({ collection: { id: 'c1' } })).toBe('success');
    expect(resolveCollectionChangeOutcome({})).toBe('pending');
  });
});

describe('resolveKindChangeOutcome', () => {
  it('maps fetcher data to outcomes', () => {
    expect(resolveKindChangeOutcome(undefined)).toBe('pending');
    expect(resolveKindChangeOutcome({ error: 'bad' })).toBe('error');
    expect(resolveKindChangeOutcome({ kindId: 'k1' })).toBe('success');
    expect(resolveKindChangeOutcome({})).toBe('pending');
  });
});

describe('getFetcherIdleDialogAction', () => {
  it('closes the dialog on success after a submit completes', () => {
    expect(getFetcherIdleDialogAction(true, 'submitting', 'idle', 'success')).toEqual({
      closeDialog: true,
      clearAwaiting: true,
    });
  });

  it('keeps the dialog open on error after a submit completes', () => {
    expect(getFetcherIdleDialogAction(true, 'loading', 'idle', 'error')).toEqual({
      closeDialog: false,
      clearAwaiting: true,
    });
  });

  it('does nothing when not awaiting or fetcher did not return to idle', () => {
    expect(getFetcherIdleDialogAction(false, 'submitting', 'idle', 'success')).toBeNull();
    expect(getFetcherIdleDialogAction(true, 'idle', 'submitting', 'pending')).toBeNull();
    expect(getFetcherIdleDialogAction(true, 'submitting', 'idle', 'pending')).toBeNull();
  });
});

describe('buildKindChangeOptions', () => {
  const post = { id: 'post', name: 'post', content: { title: 'Post' }, default: true };
  const article = { id: 'ra', name: 'ra', content: { title: 'Research Article' }, default: false };
  const opinion = { id: 'op', name: 'op', content: { title: 'Opinion' }, default: false };
  const articles = {
    id: 'c1',
    name: 'articles',
    content: { title: 'Articles' },
    kinds: [post],
  };
  const siteKinds = [post, article, opinion];

  it('lists every site kind and marks the ones the collection does not allow', () => {
    const options = buildKindChangeOptions({
      siteKinds,
      collection: articles,
      canAllowKinds: true,
    });

    expect(options.map((option) => option.label)).toEqual(['Opinion', 'Post', 'Research Article']);
    expect(options.find((option) => option.id === 'post')).toEqual({ id: 'post', label: 'Post' });
    expect(options.find((option) => option.id === 'ra')).toEqual({
      id: 'ra',
      label: 'Research Article',
      badge: 'Not in Articles',
      notice:
        'Research Article will be allowed in Articles from now on, for every new submission. You can undo this in the collection settings.',
      confirmLabel: 'Allow and change kind',
    });
  });

  it('lists only the kinds the collection allows without permission to allow more', () => {
    const options = buildKindChangeOptions({
      siteKinds,
      collection: articles,
      canAllowKinds: false,
    });

    expect(options).toEqual([{ id: 'post', label: 'Post' }]);
  });

  it('names the collection by its name when it has no title', () => {
    const options = buildKindChangeOptions({
      siteKinds,
      collection: { ...articles, content: {} },
      canAllowKinds: true,
    });

    expect(options.find((option) => option.id === 'ra')?.badge).toBe('Not in articles');
  });
});
