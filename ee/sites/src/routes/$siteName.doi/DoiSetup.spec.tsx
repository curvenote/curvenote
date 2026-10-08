// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import type * as ScmsCore from '@curvenote/scms-core';

const fetcher = vi.hoisted(() => ({
  state: 'idle',
  data: undefined as object | undefined,
  Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
}));
const toastError = vi.hoisted(() => vi.fn());

vi.mock('react-router', () => ({ useFetcher: () => fetcher }));
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const original = await importOriginal<typeof ScmsCore>();
  return { ...original, ui: { ...original.ui, toastError } };
});

import { DoiSetup } from './DoiSetup.js';

const prefixError = { error: 'Enter a DOI prefix such as 10.1234.', field: 'prefix' };

describe('DoiSetup', () => {
  afterEach(() => {
    fetcher.data = undefined;
  });

  it('shows a prefix error next to the field', () => {
    fetcher.data = prefixError;
    const html = renderToStaticMarkup(<DoiSetup siteTitle="Microscopy" customPrefixEnabled />);
    expect(html).toContain('id="doi-setup-prefix-error"');
    expect(html).toContain('Enter a DOI prefix such as 10.1234.');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="doi-setup-prefix-error"');
  });
});

describe('DoiSetup, after a rejected prefix', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    toastError.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    fetcher.data = undefined;
  });

  it('returns focus to the field instead of raising a toast', () => {
    fetcher.data = prefixError;
    act(() => root.render(<DoiSetup siteTitle="Microscopy" customPrefixEnabled />));
    expect(document.activeElement?.id).toBe('doi-setup-prefix');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('still raises a toast for an error about something else', () => {
    fetcher.data = { error: 'Crossref is unavailable, try again later. Nothing was saved.' };
    act(() => root.render(<DoiSetup siteTitle="Microscopy" customPrefixEnabled />));
    expect(toastError).toHaveBeenCalledWith(
      'Crossref is unavailable, try again later. Nothing was saved.',
    );
  });
});
