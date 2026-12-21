// @vitest-environment jsdom
import { act } from 'react';
// eslint-disable-next-line import/no-extraneous-dependencies
import { createRoot, type Root } from 'react-dom/client';
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoutesStub } from 'react-router';
import { ProviderLoginUI, ProviderMark, providerLabel } from './LoginProviderButtons.js';
import { BlueskyIcon, GithubIcon, OrcidIcon } from '@scienceicons/react/24/solid';
import { Mail } from 'lucide-react';
import googleLogo from './google/logo.svg';
import oktaIcon from './okta/icon.svg';
import type { AuthProvider, LoginButtonProps } from './types.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function ContinueButton({ type, disabled }: LoginButtonProps) {
  return (
    <button type={type} disabled={disabled}>
      Continue with the design
    </button>
  );
}

async function mount(provider: string, button?: typeof ContinueButton, returnTo?: string) {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <ProviderLoginUI
          provider={provider}
          button={button}
          disabled={false}
          setSubmitting={vi.fn()}
          returnTo={returnTo}
        />
      ),
    },
  ]);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(<Stub />));
  return container;
}

describe('ProviderLoginUI', () => {
  it.each(['orcid', 'github', 'google', 'bluesky', 'okta'])(
    "draws the design's button for %s, inside the provider's form",
    async (provider) => {
      const el = await mount(provider, ContinueButton);
      const button = el.querySelector('form button');
      expect(button?.textContent).toBe('Continue with the design');
      expect(el.querySelectorAll('button')).toHaveLength(1);
      expect(el.querySelector('[aria-label^="Sign in with"]')).toBeNull();
      expect(el.querySelector('img[alt^="Sign in with"]')).toBeNull();
    },
  );

  it('draws the default button without a design', async () => {
    const el = await mount('github');
    expect(el.querySelector('button')?.getAttribute('aria-label')).toBe('Sign in with GitHub');
  });

  it('sends returnTo to the provider', async () => {
    const el = await mount('github', ContinueButton, '/app/works');
    expect(el.querySelector('form')?.getAttribute('action')).toBe(
      '/auth/github?returnTo=%2Fapp%2Fworks',
    );
  });

  it('draws the email sign-in form for email', async () => {
    const el = await mount('email', ContinueButton);
    expect(el.querySelector('input[name="email"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Continue with the design');
  });

  it('renders nothing for an unknown provider', async () => {
    const el = await mount('unknown', ContinueButton);
    expect(el.innerHTML).toBe('');
  });
});

async function draw(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(node));
  return container;
}

const MARKS: Record<AuthProvider, React.ReactElement | string> = {
  orcid: <OrcidIcon className="size-4" style={{ color: '#A6CE39' }} aria-hidden />,
  github: <GithubIcon className="size-4" aria-hidden />,
  google: googleLogo,
  firebase: googleLogo,
  email: <Mail className="size-4" aria-hidden />,
  okta: oktaIcon,
  bluesky: <BlueskyIcon className="size-4" style={{ color: '#1185fe' }} aria-hidden />,
};

describe('ProviderMark', () => {
  it.each(Object.entries(MARKS))('draws the right mark for %s', async (provider, expected) => {
    const el = await draw(<ProviderMark provider={provider} className="size-4" />);
    expect(el.children).toHaveLength(1);
    const mark = el.firstElementChild!;
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    if (typeof expected === 'string') {
      expect(mark.tagName.toLowerCase()).toBe('img');
      expect(mark.getAttribute('alt')).toBe('');
      expect(mark.getAttribute('src')).toBe(expected);
      return;
    }
    const reference = await draw(expected);
    expect(mark.outerHTML).toBe(reference.firstElementChild!.outerHTML);
  });

  it.each([
    ['orcid', 'rgb(166, 206, 57)'],
    ['bluesky', 'rgb(17, 133, 254)'],
  ])("keeps %s's brand color whatever text color the caller sets", async (provider, color) => {
    const el = await draw(<ProviderMark provider={provider} className="text-black" />);
    expect((el.firstElementChild as SVGElement).style.color).toBe(color);
  });

  it("lets a caller's class override Okta's dark invert", async () => {
    const el = await draw(<ProviderMark provider="okta" className="dark:invert-0" />);
    const classes = el.querySelector('img')!.getAttribute('class')!.split(' ');
    expect(classes).toContain('dark:invert-0');
    expect(classes).not.toContain('dark:invert');
  });

  it('draws nothing for an unknown provider', async () => {
    const el = await draw(<ProviderMark provider="unknown" />);
    expect(el.innerHTML).toBe('');
  });
});

const LABELS: Record<AuthProvider, string> = {
  orcid: 'ORCID',
  github: 'GitHub',
  google: 'Google',
  firebase: 'Google',
  email: 'email',
  okta: 'Okta',
  bluesky: 'Bluesky',
};

describe('providerLabel', () => {
  it.each(Object.entries(LABELS))('names %s %s', (provider, label) => {
    expect(providerLabel(provider)).toBe(label);
  });

  it('names nothing for an unknown provider', () => {
    expect(providerLabel('unknown')).toBeUndefined();
  });
});
