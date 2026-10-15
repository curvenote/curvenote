// @vitest-environment jsdom
/* eslint-disable import/no-extraneous-dependencies */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpandableText } from './expandable-text.js';

const observers = new Set<FakeResizeObserver>();

class FakeResizeObserver {
  constructor(private readonly callback: () => void) {}
  observe() {
    observers.add(this);
  }
  disconnect() {
    observers.delete(this);
  }
  trigger() {
    this.callback();
  }
}

function measure(paragraph: HTMLElement, scrollHeight: number, clientHeight: number) {
  Object.defineProperty(paragraph, 'scrollHeight', { configurable: true, value: scrollHeight });
  Object.defineProperty(paragraph, 'clientHeight', { configurable: true, value: clientHeight });
  act(() => {
    observers.forEach((observer) => {
      observer.trigger();
    });
  });
}

describe('ExpandableText', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    observers.clear();
    vi.unstubAllGlobals();
  });

  it('arrives clipped and waits for the browser to measure it before offering Show more', () => {
    const html = renderToStaticMarkup(
      <ExpandableText collapsedClassName="line-clamp-5 md:line-clamp-2">
        Early research shared openly before formal peer review.
      </ExpandableText>,
    );
    expect(html).toContain('line-clamp-5 md:line-clamp-2');
    expect(html).not.toContain('Show more');
  });

  it('keeps the same button, focused, when the reader collapses the text again', () => {
    act(() =>
      root.render(
        <ExpandableText collapsedClassName="line-clamp-2">
          Early research shared openly before formal peer review.
        </ExpandableText>,
      ),
    );
    const paragraph = container.querySelector('p')!;
    measure(paragraph, 120, 40);
    const button = container.querySelector('button')!;

    act(() => button.click());
    measure(paragraph, 120, 120);
    button.focus();
    act(() => button.click());

    expect(button.isConnected).toBe(true);
    expect(document.activeElement).toBe(button);
    expect(button.textContent).toBe('Show more');
  });
});
