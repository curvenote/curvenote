// @vitest-environment jsdom
/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryRouter, Form, redirect, RouterProvider } from 'react-router';
import { useSavedKey } from './useSavedKey';

let root: Root | undefined;
let outcome: 'error' | 'saved' = 'error';

function Step() {
  const key = useSavedKey();
  return (
    <Form method="post">
      <input data-testid="typed" key={key} defaultValue="" />
      <button type="submit">Save</button>
    </Form>
  );
}

async function mount() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const router = createMemoryRouter(
    [
      {
        path: '/',
        action: () => {
          if (outcome === 'saved') {
            return redirect('/');
          }
          return { error: 'Add a funder' };
        },
        loader: () => null,
        Component: Step,
        HydrateFallback: () => null,
      },
    ],
    { initialEntries: ['/'] },
  );
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<RouterProvider router={router} />));
  return container;
}

function typedInput(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>('[data-testid="typed"]');
  if (!input) {
    throw new Error('No input');
  }
  return input;
}

async function typeThenSave(container: HTMLElement) {
  typedInput(container).value = 'R01-GM123456';
  const save = container.querySelector('button');
  await act(async () => save?.click());
}

describe('useSavedKey', () => {
  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('keeps what was typed when the save came back with an error', async () => {
    outcome = 'error';
    const container = await mount();
    const before = typedInput(container);
    await typeThenSave(container);
    expect(typedInput(container)).toBe(before);
    expect(typedInput(container).value).toBe('R01-GM123456');
  });

  it('starts over when the save went through', async () => {
    outcome = 'saved';
    const container = await mount();
    const before = typedInput(container);
    await typeThenSave(container);
    expect(typedInput(container)).not.toBe(before);
    expect(typedInput(container).value).toBe('');
  });
});
