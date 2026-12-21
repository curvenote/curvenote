// @vitest-environment jsdom
import { act } from 'react';
// eslint-disable-next-line import/no-extraneous-dependencies
import { createRoot, type Root } from 'react-dom/client';
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoutesStub } from 'react-router';
import { FirebasePasswordLoginUI } from './ui.js';

vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {},
  getRedirectResult: vi.fn(),
  signInWithEmailAndPassword: vi.fn(() => new Promise(() => {})),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
}));
vi.mock('../../database/firebase/firebase.client.js', () => ({
  auth: {},
  initializeFirebase: vi.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('FirebasePasswordLoginUI', () => {
  it('tells the page while the password is being checked, so the other sign-ins wait', async () => {
    const setSubmitting = vi.fn();
    const Stub = createRoutesStub([
      {
        path: '/',
        Component: () => <FirebasePasswordLoginUI disabled={false} setSubmitting={setSubmitting} />,
      },
    ]);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root!.render(<Stub />));

    setSubmitting.mockClear();
    act(() => {
      setValue(container!.querySelector('input[name="email"]')!, 'a@b.org');
      setValue(container!.querySelector('input[name="password"]')!, 'secret');
    });
    await act(async () => {
      container!
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(setSubmitting).toHaveBeenCalledWith(true);
  });
});
