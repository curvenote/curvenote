// eslint-disable-next-line import/no-extraneous-dependencies
import { vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';

class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function clickTarget(form: HTMLFormElement, text: string): HTMLElement {
  const label = [...form.querySelectorAll<HTMLElement>('label, button')].find(
    (item) => item.textContent === text,
  );
  if (!label) {
    throw new Error(`No label or button reads "${text}"`);
  }
  return label;
}

type RenderedForm = { posted: FormData; form: HTMLFormElement };

export async function renderedForm(
  element: ReactElement,
  clickLabels?: string | string[],
  rerendered?: ReactElement,
): Promise<RenderedForm> {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  const form = document.createElement('form');
  document.body.append(form);
  const root = createRoot(form);
  try {
    await act(async () => root.render(element));
    for (const label of [clickLabels ?? []].flat()) {
      await act(async () => clickTarget(form, label).click());
    }
    if (rerendered) {
      await act(async () => root.render(rerendered));
    }
    return { posted: new FormData(form), form: form.cloneNode(true) as HTMLFormElement };
  } finally {
    act(() => root.unmount());
    form.remove();
    vi.unstubAllGlobals();
  }
}

export async function postedForm(element: ReactElement, clickLabel?: string): Promise<FormData> {
  const { posted } = await renderedForm(element, clickLabel);
  return posted;
}
