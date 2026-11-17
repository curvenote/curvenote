// @vitest-environment jsdom
/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useUnsavedChangesWarning } from './useUnsavedChangesWarning';

function ChecksStep({ saved }: { saved: object }) {
  const form = useRef<HTMLFormElement>(null);
  useUnsavedChangesWarning(form, saved);
  return (
    <form ref={form}>
      <input name="award" defaultValue="R01-GM123456" />
    </form>
  );
}

let container: HTMLDivElement;
let root: Root;

function render(saved: object) {
  act(() => root.render(<ChecksStep saved={saved} />));
}

function closeTab(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

function typeAward(value: string) {
  container.querySelector<HTMLInputElement>('input[name="award"]')!.value = value;
}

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

describe('useUnsavedChangesWarning', () => {
  it('lets the tab close when nothing changed', () => {
    render({});

    expect(closeTab()).toBe(false);
  });

  it('asks the browser to warn when an answer changed', () => {
    render({});
    typeAward('R01-GM654321');

    expect(closeTab()).toBe(true);
  });

  it('lets the tab close once the changed answer is saved', () => {
    render({});
    typeAward('R01-GM654321');
    render({});

    expect(closeTab()).toBe(false);
  });
});
