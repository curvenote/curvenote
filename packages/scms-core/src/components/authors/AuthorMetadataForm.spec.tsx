// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryRouter, Form, RouterProvider, type ActionFunctionArgs } from 'react-router';
import { AuthorMetadataForm } from './AuthorMetadataForm.js';
import type { AuthorFieldMetadata } from './mystAuthorAdapters.js';

const wangAndZhu: AuthorFieldMetadata = {
  authors: [
    { id: 'wang', name: 'Wang', affiliationIds: ['aff1'] },
    { id: 'zhu', name: 'Zhu', affiliationIds: ['aff1'] },
  ],
  affiliations: [{ id: 'aff1', name: 'Harvard Medical School' }],
};

let root: Root | undefined;

type StepFormProps = {
  carriesValue: boolean;
};

function StepForm({ carriesValue }: StepFormProps) {
  const [value, setValue] = useState(wangAndZhu);
  return (
    <Form method="post">
      {carriesValue && <input type="hidden" name="authorMetadata" value={JSON.stringify(value)} />}
      <input type="hidden" name="intent" value="save" />
      <AuthorMetadataForm value={value} onChange={setValue} />
      <button type="submit">Save</button>
    </Form>
  );
}

async function renderStep(carriesValue: boolean) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const intents: string[] = [];
  const action = async ({ request }: ActionFunctionArgs) => {
    const form = await request.formData();
    intents.push(String(form.get('intent')));
    return null;
  };
  const router = createMemoryRouter([
    { path: '/', action, Component: () => <StepForm carriesValue={carriesValue} /> },
  ]);
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<RouterProvider router={router} />));
  return { container, intents };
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

async function moveWangDownThenSave(container: HTMLElement) {
  await act(async () => buttonNamed(container, 'Edit').click());
  await act(async () => buttonNamed(container, 'Move down').click());
  await act(async () => buttonNamed(container, 'Save').click());
  await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
}

describe('AuthorMetadataForm', () => {
  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('drops its pending save when the submitted form already carries its value', async () => {
    const { container, intents } = await renderStep(true);
    await moveWangDownThenSave(container);
    expect(intents).toEqual(['save']);
  });

  it('still saves a change the submitted form does not carry', async () => {
    const { container, intents } = await renderStep(false);
    await moveWangDownThenSave(container);
    expect(intents).toEqual(['save', 'update-author-metadata']);
  });
});
