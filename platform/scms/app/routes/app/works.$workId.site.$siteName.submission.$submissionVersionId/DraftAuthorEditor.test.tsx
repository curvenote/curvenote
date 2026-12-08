// @vitest-environment jsdom
/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryRouter, RouterProvider, useLoaderData } from 'react-router';
import { ChecksStep, type AuthorFieldMetadata } from '@curvenote/scms-core';
import { DraftAuthorEditor } from './DraftAuthorEditor';

function metadataWith(affiliationName: string): AuthorFieldMetadata {
  return {
    authors: [{ id: 'wang', name: 'Wang', affiliationIds: ['aff1'] }],
    affiliations: [{ id: 'aff1', name: affiliationName }],
  };
}

let stored = metadataWith('Harvard Medical School');
let root: Root | undefined;

function EditorRoute() {
  return <DraftAuthorEditor initial={useLoaderData() as AuthorFieldMetadata} />;
}

describe('DraftAuthorEditor', () => {
  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('shows the stored authors again after the step saves and reloads', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const router = createMemoryRouter(
      [{ path: '/', loader: () => stored, Component: EditorRoute, HydrateFallback: () => null }],
      { initialEntries: ['/?step=2'] },
    );
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(<RouterProvider router={router} />));
    expect(container.textContent).toContain('Harvard Medical School');

    stored = metadataWith('Harvard Chan School');
    await act(async () => router.navigate('/?step=2', { replace: true }));
    expect(container.textContent).toContain('Harvard Chan School');
  });

  it("posts its value with the step's form only once the author changes it", async () => {
    const container = await renderEditor({
      authors: [...metadataWith('Harvard Medical School').authors, zhu],
      affiliations: metadataWith('Harvard Medical School').affiliations,
    });
    expect(postedValue(container)).toBeUndefined();

    await act(async () => buttonNamed(container, 'Move down').click());
    expect(postedValue(container)?.authors.map(({ id }) => id)).toEqual(['zhu', 'wang']);
  });

  it('opens straight on the author cards, with no summary to click through', async () => {
    const container = await renderEditor(metadataWith('Harvard Medical School'));
    expect(() => buttonNamed(container, 'Edit')).toThrow();
    expect(container.textContent).toContain('Wang');
    expect(() => buttonNamed(container, 'Edit author')).not.toThrow();
  });

  it('shows Unsaved changes in the open row once the authors change, and not before', async () => {
    const container = await renderEditor({
      authors: [...metadataWith('Harvard Medical School').authors, zhu],
      affiliations: metadataWith('Harvard Medical School').affiliations,
    });
    expect(container.textContent).not.toContain('Unsaved changes');
    await act(async () => buttonNamed(container, 'Move down').click());
    expect(container.textContent).toContain('Unsaved changes');
  });

  it("keeps Enter inside the editor from submitting the step's form", async () => {
    const container = await renderEditor(metadataWith('Harvard Medical School'));
    await act(async () => buttonNamed(container, 'Edit author').click());
    const name = container.querySelector('input[placeholder="Enter full name"]');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    name?.dispatchEvent(enter);
    expect(name).not.toBeNull();
    expect(enter.defaultPrevented).toBe(true);
  });
});

const zhu = { id: 'zhu', name: 'Zhu', affiliationIds: ['aff1'] };

const failingRow = {
  id: 'authors-have-affiliations',
  label: 'Affiliations',
  value: '',
  issues: [{ message: 'Zhu has no affiliation' }],
};

async function renderEditor(initial: AuthorFieldMetadata) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const router = createMemoryRouter([
    {
      path: '/',
      Component: () => (
        <ChecksStep
          rows={[failingRow]}
          integrity={null}
          editing={{ authorMetadata: initial, values: { title: 'A careful note-taking strategy' } }}
          authorEditor={<DraftAuthorEditor initial={initial} />}
        />
      ),
    },
  ]);
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<RouterProvider router={router} />));
  await act(async () => buttonNamed(container, 'Edit authors').click());
  return container;
}

function postedValue(container: HTMLElement): AuthorFieldMetadata | undefined {
  const input = container.querySelector<HTMLInputElement>('input[name="authorMetadata"]');
  return input ? JSON.parse(input.value) : undefined;
}

function buttonNamed(container: HTMLElement, name: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find(
    (candidate) => candidate.getAttribute('aria-label') === name || candidate.textContent === name,
  );
  if (!button) {
    throw new Error(`No button named ${name}`);
  }
  return button;
}
