// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

const fetcher = vi.hoisted(() => ({ state: 'idle', data: undefined, submit: vi.fn() }));

vi.mock('react-router', () => ({
  useFetcher: () => fetcher,
  useLocation: () => ({ pathname: '/app/sites/example/compute', search: '', hash: '' }),
}));

import { ComputeUpsell, computeRequestMessage } from './ComputeUpsell.js';

const site = {
  name: 'example',
  title: 'Example Proceedings',
  url: 'https://example.curvenote.com',
};
const user = { name: 'Ada Lovelace', role: 'Site admin' };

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

  it('offers Compute as an add-on for any plan', () => {
    act(() => root.render(<ComputeUpsell site={site} user={user} />));
    expect(container.textContent).toContain(
      'Let readers run the code behind Example Proceedings’s research',
    );
    expect(container.textContent).toContain('Run a notebook’s cells');
    expect(container.textContent).toContain('Rerun a figure and interact with it');
    expect(container.textContent).toContain('Open a submission in Jupyter');
    expect(container.textContent).toContain('Compute is available as an add-on for any plan');
  });

  it('opens the sales dialog with the site and requester filled in', () => {
    act(() => root.render(<ComputeUpsell site={site} user={user} />));
    const button = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Contact sales',
    );
    act(() => button?.click());

    expect(document.body.textContent).toContain('Add Compute to Example Proceedings');
    const textarea = document.body.querySelector('textarea');
    expect(textarea?.value).toBe(computeRequestMessage(site, user));
    expect(textarea?.value).toContain(
      'I’d like to learn more about adding Compute to Example Proceedings.',
    );
    expect(textarea?.value).toContain('Site: Example Proceedings (https://example.curvenote.com)');
    expect(textarea?.value).toContain('My name: Ada Lovelace');
    expect(textarea?.value).toContain('My role: Site admin');
  });
});
