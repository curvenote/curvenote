// @vitest-environment jsdom
import { act } from 'react';
// eslint-disable-next-line import/no-extraneous-dependencies
import { createRoot, type Root } from 'react-dom/client';
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoutesStub } from 'react-router';
import { DeploymentProvider, type ClientDeploymentConfig } from '@curvenote/scms-core';
import { CoreSignInForm } from './CoreSignInForm';
import { useSignInState } from './signInState';

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<{ ui: Record<string, unknown> }>();
  return { ...actual, ui: { ...actual.ui, toastError } };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  toastError.mockReset();
});

function Harness() {
  const signIn = useSignInState();
  return <CoreSignInForm signIn={signIn} />;
}

async function mount(url: string, authProviders: unknown[]) {
  const config = {
    authProviders,
    signupConfig: { signin: { mode: 'all' }, signup: {} },
    branding: {},
  } as unknown as ClientDeploymentConfig;
  const Stub = createRoutesStub([
    {
      path: '/login',
      Component: () => (
        <DeploymentProvider config={config}>
          <Harness />
        </DeploymentProvider>
      ),
    },
  ]);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(<Stub initialEntries={[url]} />));
  return container;
}

function buttonNamed(el: HTMLElement, text: string) {
  return [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
}

describe('CoreSignInForm', () => {
  it("lists providers in scms-core's order, each with its label and mark", async () => {
    const el = await mount('/login', [
      { provider: 'bluesky', allowLogin: true },
      { provider: 'okta', allowLogin: true },
      { provider: 'email', allowLogin: true },
      { provider: 'google', allowLogin: true },
      { provider: 'github', allowLogin: true },
      { provider: 'orcid', allowLogin: true },
    ]);
    const buttons = [...el.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Continue with ORCID',
      'Continue with GitHub',
      'Continue with Google',
      'Continue with email',
      'Continue with Okta',
      'Continue with Bluesky',
    ]);
    for (const button of buttons) {
      expect(button.querySelector('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it('opens the email code and password forms in place of "Continue with email"', async () => {
    const el = await mount('/login', [
      { provider: 'email', allowLogin: true },
      { provider: 'firebase', allowLogin: true },
    ]);
    expect(el.querySelector('input[type="email"]')).toBeNull();
    await act(async () => buttonNamed(el, 'Continue with email')!.click());
    expect(buttonNamed(el, 'Continue with email')).toBeUndefined();
    expect(el.querySelectorAll('input[name="email"]')).toHaveLength(2);
    expect(el.querySelector('input[name="password"]')).not.toBeNull();
    expect(buttonNamed(el, 'Send code')).toBeDefined();
    expect(el.querySelector('form[action="/auth/email"]')).not.toBeNull();
  });

  it('opens only the password form when there is no email code', async () => {
    const el = await mount('/login', [{ provider: 'firebase', allowLogin: true }]);
    await act(async () => buttonNamed(el, 'Continue with email')!.click());
    expect(el.querySelector('input[name="password"]')).not.toBeNull();
    expect(buttonNamed(el, 'Send code')).toBeUndefined();
  });

  it('shows the last error above the buttons, and toasts it', async () => {
    const el = await mount('/login?error=true&provider=github&status=401&message=Denied', [
      { provider: 'github', allowLogin: true },
    ]);
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Could not sign in using github');
    expect(alert?.textContent).toContain('[401] Denied');
    expect(alert?.compareDocumentPosition(buttonNamed(el, 'Continue with GitHub')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(toastError).toHaveBeenCalledOnce();
  });
});
