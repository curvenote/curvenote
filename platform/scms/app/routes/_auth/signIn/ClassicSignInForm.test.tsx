// @vitest-environment jsdom
import { act } from 'react';
// eslint-disable-next-line import/no-extraneous-dependencies
import { createRoot, type Root } from 'react-dom/client';
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoutesStub } from 'react-router';
import { DeploymentProvider, type ClientDeploymentConfig } from '@curvenote/scms-core';
import { ClassicSignInForm } from './ClassicSignInForm';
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
  return <ClassicSignInForm signIn={signIn} />;
}

type MountOptions = {
  authProviders?: Record<string, unknown>[];
  signin?: Record<string, unknown>;
};

async function mount(url: string, { authProviders, signin }: MountOptions = {}) {
  const config = {
    authProviders: authProviders ?? [{ provider: 'github', allowLogin: true }],
    signupConfig: { signin: { mode: 'all', ...signin }, signup: {} },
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

describe('ClassicSignInForm', () => {
  it('shows the error from the last attempt by the form, and toasts it', async () => {
    const el = await mount('/login?error=true&provider=github&status=401&message=Denied');
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Could not sign in using github');
    expect(alert?.textContent).toContain('[401] Denied');
    expect(toastError).toHaveBeenCalledOnce();
  });

  it('shows no error without one in the URL', async () => {
    const el = await mount('/login');
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('GitHub');
    expect(toastError).not.toHaveBeenCalled();
  });

  describe('providers', () => {
    const providers = [
      { provider: 'orcid', allowLogin: true },
      { provider: 'github', allowLogin: true },
      { provider: 'bluesky', allowLogin: true },
      { provider: 'okta', allowLogin: false },
    ];

    function labels(el: HTMLElement) {
      return Array.from(el.querySelectorAll('button[aria-label^="Sign in with"]')).map((b) =>
        b.getAttribute('aria-label'),
      );
    }

    function clickButton(el: HTMLElement, text: string) {
      const button = Array.from(el.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(text),
      );
      return act(async () => button!.click());
    }

    it('lists the providers that allow sign-in, in config order', async () => {
      const el = await mount('/login', { authProviders: providers });
      expect(labels(el)).toEqual([
        'Sign in with ORCID',
        'Sign in with GitHub',
        'Sign in with Bluesky',
      ]);
    });

    it('in preferred mode shows only the preferred provider until more options are asked for', async () => {
      const el = await mount('/login', {
        authProviders: providers,
        signin: { mode: 'preferred', preferred: 'github' },
      });
      expect(labels(el)).toEqual(['Sign in with GitHub']);
      await clickButton(el, 'More sign in options');
      expect(labels(el)).toEqual([
        'Sign in with GitHub',
        'Sign in with ORCID',
        'Sign in with Bluesky',
      ]);
    });

    it('in preferred mode shows a configuration error when the preferred provider is not offered', async () => {
      const el = await mount('/login', {
        authProviders: providers,
        signin: { mode: 'preferred', preferred: 'okta' },
      });
      expect(el.textContent).toContain('Configuration Error: Preferred provider not found');
      expect(labels(el)).toEqual([]);
    });

    it('keeps the email and password form behind its link, with the configured text', async () => {
      const authProviders = [{ provider: 'github', allowLogin: true }, firebaseProvider()];
      const el = await mount('/login', {
        authProviders,
        signin: { alternativePrompt: 'Use a password instead' },
      });
      expect(el.querySelector('input[type="password"]')).toBeNull();
      await clickButton(el, 'Use a password instead');
      expect(el.querySelector('input[type="password"]')).not.toBeNull();
    });

    it('offers the email and password form under its default text', async () => {
      const el = await mount('/login', { authProviders: [firebaseProvider()] });
      expect(el.textContent).toContain('Sign in with email and password');
    });

    it('does not offer the email and password form when passwordLogin is false', async () => {
      const el = await mount('/login', {
        authProviders: [{ ...firebaseProvider(), passwordLogin: false }],
      });
      expect(el.textContent).not.toContain('Sign in with email and password');
      expect(el.querySelector('input[type="password"]')).toBeNull();
    });
  });

  describe('prompt and sign-up link', () => {
    it('shows the default prompt and the sign-up link', async () => {
      const el = await mount('/login');
      expect(el.querySelector('h2')?.textContent).toBe('Sign in or sign up');
      expect(el.querySelector('a[href="/signup"]')?.textContent).toBe('Sign up');
    });

    it('shows the configured prompt', async () => {
      const el = await mount('/login', { signin: { prompt: 'Welcome back' } });
      expect(el.querySelector('h2')?.textContent).toBe('Welcome back');
    });
  });
});

function firebaseProvider() {
  return { provider: 'firebase', allowLogin: true };
}
