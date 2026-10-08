// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type * as ScmsCore from '@curvenote/scms-core';

const fetcher = vi.hoisted(() => ({
  state: 'idle',
  data: undefined as object | undefined,
  reset: () => {},
  Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
}));
const toastError = vi.hoisted(() => vi.fn());

vi.mock('react-router', () => ({ useFetcher: () => fetcher }));
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const original = await importOriginal<typeof ScmsCore>();
  return { ...original, ui: { ...original.ui, toastError } };
});

import { DoiAccountCard } from './DoiAccountCard.js';

const config = {
  mode: 'CUSTOM_PREFIX',
  prefix: '10.5555',
  prefix_owner: 'EMS',
  role: null,
  status: 'PENDING_ROLE',
  occ: 3,
};

describe('DoiAccountCard', () => {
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

  const render = () =>
    act(() =>
      root.render(
        <DoiAccountCard
          config={config}
          siteTitle="Microscopy"
          customPrefixEnabled
          depositorEmail="doi@curvenote.com"
          isSystemAdmin={false}
        />,
      ),
    );

  it('leaves a prefix error to the field instead of raising a toast', () => {
    fetcher.data = { error: 'Prefix not found at Crossref.', field: 'prefix' };
    render();
    expect(toastError).not.toHaveBeenCalled();
    expect(container.querySelector('#doi-prefix-error')?.textContent).toBe(
      'Prefix not found at Crossref.',
    );
  });

  it('still raises a toast for an error about something else', () => {
    fetcher.data = { error: 'Configuration changed, reload the page.' };
    render();
    expect(toastError).toHaveBeenCalledWith('Configuration changed, reload the page.');
  });
});
