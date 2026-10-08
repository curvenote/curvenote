// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

vi.mock('react-router', () => ({
  useFetcher: () => ({ state: 'idle', data: undefined, submit: vi.fn() }),
  useLocation: () => ({ pathname: '/app/sites/north/advanced', search: '', hash: '' }),
}));

import { ContactCurvenote } from './ContactCurvenote.js';

describe('ContactCurvenote', () => {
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
    container.remove();
  });

  it('shows its message with a Curvenote support link that opens the help dialog with its own title and prompt', () => {
    act(() =>
      root.render(
        <ContactCurvenote
          message="This Site has registered DOIs, so it cannot be made private."
          contactIf="it needs to be private"
          title="Make a Site with DOIs private"
          prompt="Why does this Site need to be private?"
        />,
      ),
    );
    expect(document.body.textContent).toContain(
      'This Site has registered DOIs, so it cannot be made private. Contact Curvenote support if it needs to be private.',
    );

    const button = [...document.body.querySelectorAll('button')].find(
      (b) => b.textContent === 'Curvenote support',
    );
    act(() => button?.click());

    expect(document.body.textContent).toContain('Make a Site with DOIs private');
    expect(document.body.textContent).toContain('Why does this Site need to be private?');
  });
});
