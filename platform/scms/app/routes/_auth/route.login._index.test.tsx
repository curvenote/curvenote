/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub } from 'react-router';
import {
  DeploymentProvider,
  Theme,
  ThemeProvider,
  type ClientDeploymentConfig,
  type SignInDesignProps,
} from '@curvenote/scms-core';

const { appConfig } = vi.hoisted(() => ({
  appConfig: { current: {} as Record<string, unknown> },
}));

vi.mock('@curvenote/scms-server', () => ({
  withContext: vi.fn(async () => ({ $config: appConfig.current })),
}));

vi.mock('../../extensions/client', () => {
  function Framed({ signIn }: SignInDesignProps) {
    return (
      <section data-design="framed">
        {signIn.providers.map((p) => (
          <span key={p.provider}>{`state:${p.provider}`}</span>
        ))}
      </section>
    );
  }
  return {
    extensions: [
      {
        id: 'test-ext',
        name: 'Test extension',
        description: 'Supplies sign-in designs',
        registerNavigation: () => [],
        getSignInDesigns: () => [
          { id: 'basic', name: 'Basic', component: Framed },
          { id: 'framed', name: 'Framed', component: Framed },
        ],
      },
    ],
  };
});

import type { Route } from './+types/route.login._index';
import LoginArea, { loader } from './route.login._index';

function configWith(app: Record<string, unknown>) {
  appConfig.current = { app };
}

async function load() {
  return loader({ request: new Request('http://localhost/login'), params: {} } as never);
}

const PROVIDERS = [
  { provider: 'github', allowLogin: true },
  { provider: 'orcid', allowLogin: true },
  { provider: 'google', allowLogin: false },
];

function render(
  design: { id: string; extensionId?: string },
  config: Partial<ClientDeploymentConfig> = {},
) {
  const clientConfig = {
    authProviders: PROVIDERS,
    signupConfig: { signin: {}, signup: {} },
    branding: {},
    ...config,
  } as unknown as ClientDeploymentConfig;
  const Stub = createRoutesStub([
    {
      path: '/login',
      Component: () => (
        <ThemeProvider specifiedTheme={Theme.LIGHT}>
          <DeploymentProvider config={clientConfig}>
            <LoginArea {...({ loaderData: { design } } as unknown as Route.ComponentProps)} />
          </DeploymentProvider>
        </ThemeProvider>
      ),
    },
  ]);
  return renderToStaticMarkup(<Stub initialEntries={['/login']} />);
}

afterEach(() => vi.restoreAllMocks());

describe('/login loader', () => {
  it('picks Core when the extension is not enabled', async () => {
    configWith({ extensions: {} });
    expect(await load()).toEqual({ design: { id: 'core', extensionId: undefined } });
  });

  it("picks the extension's basic design when it is enabled and no design is named", async () => {
    configWith({ extensions: { 'test-ext': {} } });
    expect(await load()).toEqual({ design: { id: 'basic', extensionId: 'test-ext' } });
  });

  it('picks the named design', async () => {
    configWith({ extensions: { 'test-ext': {} }, branding: { signIn: { design: 'framed' } } });
    expect(await load()).toEqual({ design: { id: 'framed', extensionId: 'test-ext' } });
  });

  it('keeps classic when named, even with the extension on', async () => {
    configWith({ extensions: { 'test-ext': {} }, branding: { signIn: { design: 'classic' } } });
    expect(await load()).toEqual({ design: { id: 'classic', extensionId: undefined } });
  });

  it('falls back and warns when nobody supplies the named design', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    configWith({
      extensions: { 'test-ext': { enabled: false } },
      branding: { signIn: { design: 'framed' } },
    });
    expect(await load()).toEqual({ design: { id: 'core', extensionId: undefined } });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"framed"'));
  });
});

describe('/login page', () => {
  it('shows Core with a "Continue with" button for each provider that allows sign-in', () => {
    const html = render({ id: 'core' });
    expect(html).toContain('data-name="sign-in-core"');
    expect(html).toContain('Welcome to Curvenote');
    expect(html).toContain('Continue with GitHub');
    expect(html).toContain('action="/auth/orcid"');
    expect(html).not.toContain('Continue with Google');
    expect(html).not.toContain('Continue with email');
    expect(html).toContain('Runs on');
  });

  it('lists ORCID, GitHub, Google, email, then the rest, whatever the config order', () => {
    const html = render(
      { id: 'core' },
      {
        authProviders: [
          { provider: 'bluesky', allowLogin: true },
          { provider: 'okta', allowLogin: true },
          { provider: 'email', allowLogin: true },
          { provider: 'github', allowLogin: true },
          { provider: 'google', allowLogin: true },
          { provider: 'orcid', allowLogin: true },
        ] as ClientDeploymentConfig['authProviders'],
      },
    );
    const order = ['ORCID', 'GitHub', 'Google', 'email', 'Okta', 'Bluesky'].map((label) =>
      html.indexOf(`Continue with ${label}`),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('offers Google and email for Firebase, and keeps the email form behind its button', () => {
    const html = render(
      { id: 'core' },
      {
        authProviders: [
          { provider: 'firebase', allowLogin: true },
        ] as ClientDeploymentConfig['authProviders'],
      },
    );
    expect(html).toContain('Continue with Google');
    expect(html).toContain('Continue with email');
    expect(html).not.toContain('type="password"');
  });

  it("leaves email out when Firebase's password form is off and there is no email code", () => {
    const html = render(
      { id: 'core' },
      {
        authProviders: [
          { provider: 'firebase', allowLogin: true, passwordLogin: false },
        ] as ClientDeploymentConfig['authProviders'],
      },
    );
    expect(html).toContain('Continue with Google');
    expect(html).not.toContain('Continue with email');
  });

  it('has no prompt and no sign-up link in Core', () => {
    const html = render({ id: 'core' });
    expect(html).not.toContain('Sign in or sign up');
    expect(html).not.toContain('href="/signup"');
  });

  it("links Curvenote's terms by default, and the deployment's when it sets them", () => {
    const plain = render({ id: 'core' });
    expect(plain).toContain('By continuing you agree to Curvenote’s');
    expect(plain).toContain('href="https://curvenote.com/legal"');
    const html = render(
      { id: 'core' },
      {
        branding: {
          signIn: {
            termsUrl: 'https://example.com/terms',
            privacyUrl: 'https://example.com/privacy',
          },
        },
      },
    );
    expect(html).toContain('href="https://example.com/terms"');
    expect(html).toContain('href="https://example.com/privacy"');
    expect(html).toContain('By continuing you agree to the');
    expect(html).not.toContain('Curvenote’s');
  });

  it("ignores the deployment's logo and splash in Core", () => {
    const html = render(
      { id: 'core' },
      { branding: { logo: '/test-logo.svg', splash: '/test-splash.png', title: 'Test Platform' } },
    );
    expect(html).not.toContain('/test-logo.svg');
    expect(html).not.toContain('/test-splash.png');
    expect(html).not.toContain('Test Platform');
  });

  it("shows the classic page with the deployment's logo and title", () => {
    const html = render(
      { id: 'classic' },
      { branding: { logo: '/test-logo.svg', title: 'Test Platform' } },
    );
    expect(html).toContain('src="/test-logo.svg"');
    expect(html).toContain('Test Platform');
    expect(html).toContain('Sign in with GitHub');
  });

  it("gives an extension's design the sign-in state", () => {
    const html = render({ id: 'framed', extensionId: 'test-ext' });
    expect(html).toMatch(/<section data-design="framed">.*state:github.*state:orcid.*<\/section>/s);
    expect(html).not.toContain('state:google');
    expect(html).not.toContain('Welcome to Curvenote');
  });

  it('puts the preferred provider first in Core', () => {
    const html = render(
      { id: 'core' },
      { signupConfig: { signin: { mode: 'preferred', preferred: 'github' }, signup: {} } },
    );
    expect(html.indexOf('Continue with GitHub')).toBeLessThan(html.indexOf('Continue with ORCID'));
  });

  it('shows only the preferred provider up front in preferred mode on the classic page', () => {
    const html = render(
      { id: 'classic' },
      { signupConfig: { signin: { mode: 'preferred', preferred: 'orcid' }, signup: {} } },
    );
    expect(html).toContain('action="/auth/orcid"');
    expect(html).not.toContain('Sign in with GitHub');
  });
});
