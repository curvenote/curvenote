// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { SiteDTO } from '@curvenote/common';
import type * as ScmsCore from '@curvenote/scms-core';
import type { SiteWithAppData } from '../../backend/db.server.js';

const fetcher = vi.hoisted(() => ({
  state: 'idle',
  data: undefined as unknown,
  submit: vi.fn(),
  Form: undefined as unknown,
}));
const toasts = vi.hoisted(() => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));

vi.mock('react-router', async () => {
  const { createElement } = await import('react');
  fetcher.Form = (props: Record<string, unknown>) => createElement('form', props);
  return {
    useFetcher: () => fetcher,
    useLocation: () => ({ pathname: '/app/sites/north/advanced', search: '', hash: '' }),
  };
});

vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return { ...actual, ui: { ...actual.ui, ...toasts } };
});

import { SiteSettingsForm } from './SiteSettingsForm.js';

const site = { name: 'north', title: 'north', description: '', private: false } as SiteDTO;
const siteWithAppData = { data: {} } as unknown as SiteWithAppData;

describe('SiteSettingsForm feedback', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    toasts.toastError.mockClear();
    toasts.toastSuccess.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows a validation error once, as a toast', () => {
    fetcher.data = {
      error: { message: 'Title is required', details: { issues: [] } },
    };

    act(() =>
      root.render(
        <SiteSettingsForm
          site={site}
          siteWithAppData={siteWithAppData}
          liveDoiCount={0}
          canOverrideDoiLock={false}
          canManageCompute={false}
        />,
      ),
    );

    expect(toasts.toastError).toHaveBeenCalledTimes(1);
    expect(toasts.toastError).toHaveBeenCalledWith('Title is required');
    expect(container.textContent).not.toContain('Title is required');
  });

  it.each([
    { who: 'a site admin', canOverrideDoiLock: false, disabled: true },
    { who: 'a system admin', canOverrideDoiLock: true, disabled: false },
  ])(
    'disables Private site for $who only when the Site has DOIs',
    ({ canOverrideDoiLock, disabled }) => {
      fetcher.data = undefined;
      act(() =>
        root.render(
          <SiteSettingsForm
            site={site}
            siteWithAppData={siteWithAppData}
            liveDoiCount={1}
            canOverrideDoiLock={canOverrideDoiLock}
            canManageCompute={canOverrideDoiLock}
          />,
        ),
      );
      const checkbox = container.querySelector('#private') as HTMLButtonElement;
      expect(checkbox.disabled).toBe(disabled);
      expect(container.textContent?.includes("so it can't be made private")).toBe(disabled);
    },
  );

  it.each([
    { who: 'a site admin', canManageCompute: false, disabled: true },
    { who: 'a system admin', canManageCompute: true, disabled: false },
  ])(
    'lets only a system admin switch Compute, so $who sees it disabled=$disabled',
    ({ canManageCompute, disabled }) => {
      fetcher.data = undefined;
      act(() =>
        root.render(
          <SiteSettingsForm
            site={site}
            siteWithAppData={siteWithAppData}
            liveDoiCount={0}
            canOverrideDoiLock={canManageCompute}
            canManageCompute={canManageCompute}
          />,
        ),
      );
      const checkbox = container.querySelector('#computeEnabled') as HTMLButtonElement;
      expect(checkbox.disabled).toBe(disabled);
    },
  );

  it('does not submit when a system admin cancels making a Site with DOIs private', () => {
    fetcher.data = undefined;
    const confirm = vi.spyOn(window, 'confirm');
    act(() =>
      root.render(
        <SiteSettingsForm
          site={site}
          siteWithAppData={siteWithAppData}
          liveDoiCount={2}
          canOverrideDoiLock
          canManageCompute
        />,
      ),
    );
    act(() => (container.querySelector('#private') as HTMLElement).click());
    const submit = () => {
      const event = new Event('submit', { bubbles: true, cancelable: true });
      act(() => container.querySelector('form')!.dispatchEvent(event));
      return event;
    };

    confirm.mockReturnValueOnce(false);
    expect(submit().defaultPrevented).toBe(true);
    confirm.mockReturnValueOnce(true);
    expect(submit().defaultPrevented).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('its 2 registered DOIs'));
    confirm.mockRestore();
  });
});
