// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';

vi.mock('@curvenote/scms-server', () => ({}));
vi.mock('@curvenote/scms-db', () => ({ ActivityType: {} }));

import { shouldRevalidate } from './route.js';

const args = (intent: string) => {
  const formData = new FormData();
  formData.set('intent', intent);
  return { formData, defaultShouldRevalidate: true } as Parameters<typeof shouldRevalidate>[0];
};

describe('shouldRevalidate', () => {
  it('keeps the page data after a journal search, which writes nothing', () => {
    expect(shouldRevalidate(args('search-journal'))).toBe(false);
  });

  it('keeps the page data after generating a journal DOI, which writes nothing', () => {
    expect(shouldRevalidate(args('generate-journal-doi'))).toBe(false);
  });

  it('reloads the page data after a write', () => {
    expect(shouldRevalidate(args('update-journal'))).toBe(true);
  });
});
