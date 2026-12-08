// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getInitialFiltersFromURL, updateURLWithState } from './url-state-utils.js';

function stubWindow(pathname: string, search = '') {
  const replaceState = vi.fn();
  vi.stubGlobal('window', { location: { pathname, search }, history: { replaceState } });
  return replaceState;
}

describe('updateURLWithState', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('leaves the default filters out of the URL', () => {
    const replaceState = stubWindow('/app/platform/users');
    const defaults = { __all_filters: true };
    updateURLWithState({ __all_filters: true }, '', true, defaults);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/app/platform/users');
  });

  it('drops a filters param once the filters are back to the defaults', () => {
    const replaceState = stubWindow('/app/platform/users', '?filters=x&search=ada');
    updateURLWithState({ __all_filters: true }, 'ada', true, { __all_filters: true });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/app/platform/users?search=ada');
  });

  it('writes filters that differ from the defaults, and reads them back', () => {
    const replaceState = stubWindow('/app/platform/users');
    const defaults = { __all_filters: true };
    updateURLWithState({ 'role-ADMIN': true }, '', true, defaults);
    const url = replaceState.mock.calls[0][2] as string;
    expect(url).toMatch(/^\/app\/platform\/users\?filters=/);
    const params = new URLSearchParams(url.split('?')[1]);
    expect(getInitialFiltersFromURL(defaults, params)).toEqual({ 'role-ADMIN': true });
  });

  it('writes any filters when no defaults are given', () => {
    const replaceState = stubWindow('/app/platform/users');
    updateURLWithState({ __all_filters: true });
    expect(replaceState.mock.calls[0][2]).toMatch(/\?filters=/);
  });
});
