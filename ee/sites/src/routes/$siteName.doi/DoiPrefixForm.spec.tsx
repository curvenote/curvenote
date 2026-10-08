// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { DoiPrefixForm } from './DoiPrefixForm.js';

const config = {
  mode: 'CUSTOM_PREFIX',
  prefix: '10.5555',
  prefix_owner: 'EMS',
  role: null,
  status: 'PENDING_ROLE',
  occ: 3,
};
const prefixError = { error: "This is Curvenote's prefix.", field: 'prefix' as const };

const fakeFetcher = (data?: object, state = 'idle') =>
  ({
    state,
    data,
    reset: vi.fn(),
    Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
  }) as never;

const form = (fetcher: never) => (
  <DoiPrefixForm config={config} editable owner="EMS" fetcher={fetcher} />
);

describe('DoiPrefixForm', () => {
  it('shows the owner on its own line, so its punctuation is left as Crossref has it', () => {
    const html = renderToStaticMarkup(
      <DoiPrefixForm
        config={config}
        editable
        owner="Yahoo!"
        journalTitle="Elemental Microscopy"
        fetcher={fakeFetcher()}
      />,
    );
    expect(html).toContain('Owner at Crossref: <span class="font-medium">Yahoo!</span></p>');
    expect(html).toMatch(/<p[^>]*>Editable until the role is linked\. Changing it removes/);
  });

  it('shows Unknown when Crossref has no owner name', () => {
    const html = renderToStaticMarkup(
      <DoiPrefixForm
        config={{ ...config, status: 'ACTIVE' }}
        editable={false}
        owner={null}
        fetcher={fakeFetcher()}
      />,
    );
    expect(html).toContain('Owner at Crossref: <span class="font-medium">Unknown</span></p>');
    expect(html).toMatch(/<p[^>]*>Contact Curvenote to change the prefix\.<\/p>/);
  });

  it('shows a prefix error next to the field', () => {
    const html = renderToStaticMarkup(form(fakeFetcher(prefixError)));
    expect(html).toContain('id="doi-prefix-error"');
    expect(html).toContain('This is Curvenote&#x27;s prefix.');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="doi-prefix-error"');
  });

  it('hides the previous error while the next save is in flight', () => {
    const html = renderToStaticMarkup(form(fakeFetcher(prefixError, 'submitting')));
    expect(html).not.toContain('id="doi-prefix-error"');
  });

  it('leaves errors about something else to the card', () => {
    const html = renderToStaticMarkup(form(fakeFetcher({ error: 'Crossref is unavailable.' })));
    expect(html).not.toContain('Crossref is unavailable.');
    expect(html).not.toContain('aria-invalid="true"');
  });
});

describe('DoiPrefixForm, after a rejected prefix', () => {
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

  it('returns focus to the field', () => {
    act(() => root.render(form(fakeFetcher(prefixError))));
    expect(document.activeElement?.id).toBe('doi-prefix');
  });

  it('leaves focus where the user moved it when the form re-renders', () => {
    const fetcher = fakeFetcher(prefixError);
    act(() => root.render(form(fetcher)));
    const elsewhere = container.appendChild(document.createElement('button'));
    act(() => elsewhere.focus());
    act(() => root.render(form(fetcher)));
    expect(document.activeElement).toBe(elsewhere);
  });

  it('returns focus again when the next save is rejected with the same error', () => {
    const fetcher = fakeFetcher(prefixError) as { data: object };
    act(() => root.render(form(fetcher as never)));
    act(() => (document.activeElement as HTMLElement).blur());
    fetcher.data = { ...prefixError };
    act(() => root.render(form(fetcher as never)));
    expect(document.activeElement?.id).toBe('doi-prefix');
  });

  it('clears the error when the draft is discarded', () => {
    const fetcher = fakeFetcher(prefixError) as { reset: () => void };
    act(() => root.render(form(fetcher as never)));
    const input = container.querySelector<HTMLInputElement>('#doi-prefix')!;
    act(() => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setValue.call(input, '10.62329');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const discard = [...container.querySelectorAll('button')].find(
      (el) => el.textContent === 'Discard',
    )!;
    act(() => discard.click());
    expect(fetcher.reset).toHaveBeenCalled();
  });
});
