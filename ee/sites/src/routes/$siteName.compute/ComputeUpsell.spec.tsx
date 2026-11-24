// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

const fetcher = vi.hoisted(() => ({ state: 'idle', data: undefined, submit: vi.fn() }));

vi.mock('react-router', () => ({
  useFetcher: () => fetcher,
  useLocation: () => ({ pathname: '/app/sites/scipy/compute', search: '', hash: '' }),
}));

import { ComputeUpsell, computeRequestMessage } from './ComputeUpsell.js';

const site = { name: 'scipy', title: 'Example Proceedings' };

describe('ComputeUpsell', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('says compute is not in the plan', () => {
    act(() => root.render(<ComputeUpsell site={site} />));
    expect(container.textContent).toContain('Compute isn’t part of Example Proceedings’s plan');
  });

  it('opens the support dialog with a message naming the site', () => {
    act(() => root.render(<ComputeUpsell site={site} />));
    const button = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Contact support',
    );
    act(() => button?.click());

    expect(document.body.textContent).toContain('Add compute to Example Proceedings');
    const textarea = document.body.querySelector('textarea');
    expect(textarea?.value).toBe(computeRequestMessage(site));
    expect(textarea?.value).toContain('Example Proceedings (scipy)');
  });
});
