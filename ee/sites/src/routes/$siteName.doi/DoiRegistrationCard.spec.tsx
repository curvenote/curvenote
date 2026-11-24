// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type * as ScmsCore from '@curvenote/scms-core';

const fetcher = vi.hoisted(() => ({
  state: 'idle',
  data: undefined as object | undefined,
  reset: () => {},
  Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
}));
const toastError = vi.hoisted(() => vi.fn());

vi.mock('react-router', () => ({
  useFetcher: () => fetcher,
  useLocation: () => ({ pathname: '/app/sites/microscopy/doi', search: '', hash: '' }),
}));
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const original = await importOriginal<typeof ScmsCore>();
  return { ...original, ui: { ...original.ui, toastError } };
});

import { DoiRegistrationCard } from './DoiRegistrationCard.js';
import { CONTACT_SALES_URL } from './doi.utils.js';

const curvenoteConfig = {
  mode: 'CURVENOTE_PREFIX',
  prefix: '10.62329',
  prefix_owner: null,
  role: null,
  status: 'ACTIVE',
  occ: 1,
};

const config = {
  mode: 'CUSTOM_PREFIX',
  prefix: '10.5555',
  prefix_owner: 'EMS',
  role: null,
  status: 'PENDING_ROLE',
  occ: 3,
};

describe('DoiRegistrationCard', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    toastError.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    fetcher.data = undefined;
  });

  const render = (overrides: Partial<Parameters<typeof DoiRegistrationCard>[0]> = {}) =>
    act(() =>
      root.render(
        <DoiRegistrationCard
          config={config}
          customPrefixEnabled
          depositorEmail="doi@curvenote.com"
          canManageDoiRoles={false}
          resetDescription="Microscopy goes back to the first-time setup."
          {...overrides}
        />,
      ),
    );
  const buttons = () => [...container.querySelectorAll('button')].map((b) => b.textContent);
  const clickButton = (label: string) => {
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent === label);
    act(() => button!.click());
  };

  it('leaves a prefix error to the field instead of raising a toast', () => {
    fetcher.data = { error: 'Prefix not found at Crossref.', field: 'prefix' };
    render();
    clickButton('Edit');
    expect(toastError).not.toHaveBeenCalled();
    expect(container.querySelector('#doi-prefix-error')?.textContent).toBe(
      'Prefix not found at Crossref.',
    );
  });

  it('still raises a toast for an error about something else', () => {
    fetcher.data = { error: 'Configuration changed, reload the page.' };
    render();
    expect(toastError).toHaveBeenCalledWith('Configuration changed, reload the page.');
  });

  it('shows Curvenote’s prefix as rows, with no prefix field', () => {
    render({ config: curvenoteConfig, customPrefixEnabled: false });
    const text = container.textContent;
    expect(container.querySelector('h2')?.textContent).toBe('Registration');
    expect(text).toContain('Curvenote Inc.');
    expect(text).toContain('10.62329/kfmr3846');
    expect(container.querySelector('#doi-prefix')).toBeNull();
  });

  it('points a site on Curvenote’s prefix to Sales once, and not a site that has its own', () => {
    render({ config: curvenoteConfig, customPrefixEnabled: false });
    expect(container.querySelectorAll(`a[href="${CONTACT_SALES_URL}"]`)).toHaveLength(1);
    render({ config: curvenoteConfig, customPrefixEnabled: true });
    expect(container.querySelector(`a[href="${CONTACT_SALES_URL}"]`)).toBeNull();
  });

  it('opens the prefix field on an own prefix only after Edit, and closes it on Cancel', () => {
    render();
    expect(container.textContent).toContain('EMS');
    expect(container.querySelector('#doi-prefix')).toBeNull();
    clickButton('Edit');
    expect(container.querySelector('#doi-prefix')).not.toBeNull();
    clickButton('Cancel');
    expect(container.querySelector('#doi-prefix')).toBeNull();
  });

  it('moves focus into the prefix field on Edit, and back to Edit on Cancel', () => {
    render();
    clickButton('Edit');
    expect(document.activeElement?.id).toBe('doi-prefix');
    clickButton('Cancel');
    expect(document.activeElement?.textContent).toBe('Edit');
  });

  it('returns focus to Edit once the saved prefix comes back', () => {
    render();
    clickButton('Edit');
    render({ config: { ...config, prefix: '10.1234', occ: 4 } });
    expect(document.activeElement?.textContent).toBe('Edit');
  });

  it('closes the prefix field once the saved prefix comes back', () => {
    render();
    clickButton('Edit');
    render({ config: { ...config, prefix: '10.1234', occ: 4 } });
    expect(container.querySelector('#doi-prefix')).toBeNull();
    expect(container.textContent).toContain('10.1234/kfmr3846');
  });

  it('closes the prefix field when the role is linked while it is open', () => {
    render();
    clickButton('Edit');
    render({ config: { ...config, role: 'elms', status: 'ACTIVE', occ: 4 } });
    expect(container.querySelector('#doi-prefix')).toBeNull();
    expect(buttons()).not.toContain('Save');
  });

  it('offers no Edit once the role is linked', () => {
    render({ config: { ...config, role: 'elms', status: 'ACTIVE' } });
    expect(buttons()).not.toContain('Edit');
    expect(container.textContent).toContain('elms');
  });

  it('shows the role as not linked while Crossref access is pending', () => {
    render();
    expect(container.textContent).toContain('Not linked yet');
    expect(container.textContent).toContain('add doi@curvenote.com as a depositor for 10.5555');
  });

  it('offers Reset DOI setup to a site admin, not to a system admin who has it in Advanced actions', () => {
    render({ config: curvenoteConfig });
    expect(buttons()).toContain('Reset DOI setup');
    render({ config: curvenoteConfig, canManageDoiRoles: true });
    expect(buttons()).not.toContain('Reset DOI setup');
  });

  it('points a site admin to support instead of Reset once Curvenote has linked the role', () => {
    render({ config: { ...config, role: 'elms', status: 'ACTIVE' } });
    expect(buttons()).not.toContain('Reset DOI setup');
    expect(buttons()).toContain('contact Curvenote support');
  });
});
