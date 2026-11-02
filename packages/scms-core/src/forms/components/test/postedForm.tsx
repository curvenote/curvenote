// eslint-disable-next-line import/no-extraneous-dependencies
import { vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';

class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function labelReading(form: HTMLFormElement, text: string): HTMLLabelElement {
  const label = [...form.querySelectorAll('label')].find((item) => item.textContent === text);
  if (!label) {
    throw new Error(`No label reads "${text}"`);
  }
  return label;
}

export async function postedForm(element: ReactElement, clickLabel?: string): Promise<FormData> {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  const form = document.createElement('form');
  document.body.append(form);
  const root = createRoot(form);
  try {
    await act(async () => root.render(element));
    if (clickLabel) {
      await act(async () => labelReading(form, clickLabel).click());
    }
    return new FormData(form);
  } finally {
    act(() => root.unmount());
    form.remove();
    vi.unstubAllGlobals();
  }
}
