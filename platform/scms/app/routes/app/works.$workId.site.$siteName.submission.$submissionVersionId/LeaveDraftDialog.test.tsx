// @vitest-environment jsdom
/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LeaveDraftDialog } from './LeaveDraftDialog';

let container: HTMLDivElement;
let root: Root;
const onStay = vi.fn();
const onLeave = vi.fn();

function render(error: string | undefined) {
  act(() =>
    root.render(
      <LeaveDraftDialog stepTitle="Checks" error={error} onStay={onStay} onLeave={onLeave} />,
    ),
  );
}

function button(label: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll('button')].find(
    (candidate) => candidate.textContent === label,
  );
  if (!found) {
    throw new Error(`No ${label} button`);
  }
  return found;
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  onStay.mockReset();
  onLeave.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('LeaveDraftDialog', () => {
  it('stays closed while the step saves', () => {
    render(undefined);

    expect(document.body.textContent).not.toContain('without saving');
  });

  it('names the step and why it was not saved', () => {
    render('Add the funder of award R01-GM123456');

    expect(document.body.textContent).toContain('Leave Checks without saving?');
    expect(document.body.textContent).toContain('Add the funder of award R01-GM123456');
  });

  it('leaves without saving or stays, as the author picks', () => {
    render('Add the funder of award R01-GM123456');

    act(() => button('Leave without saving').click());
    expect(onLeave).toHaveBeenCalledTimes(1);

    act(() => button('Stay').click());
    expect(onStay).toHaveBeenCalledTimes(1);
  });
});
