// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ComboBoxOption } from './combobox.js';
import { createDebouncedSearch, type AsyncSearchState } from './combobox-async.utils.js';

const mike = { value: 'u-mike', label: 'Mike Morrison' };
const maria = { value: 'u-maria', label: 'María López' };

function setup(onSearch: (query: string) => Promise<ComboBoxOption[]>) {
  let state: AsyncSearchState = { loading: false, options: [], error: null, query: '' };
  const search = createDebouncedSearch(onSearch, {
    minSearchLength: 3,
    wait: 300,
    onChange: (patch) => {
      state = { ...state, ...patch };
    },
  });
  return { search, state: () => state };
}

describe('createDebouncedSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('is loading as soon as the query is long enough, before the wait is over', () => {
    const onSearch = vi.fn().mockResolvedValue([mike]);
    const { search, state } = setup(onSearch);

    search('mik');

    expect(state().loading).toBe(true);
    expect(state().query).toBe('');
    expect(onSearch).not.toHaveBeenCalled();
  });

  test('shows the results once the search answers', async () => {
    const { search, state } = setup(vi.fn().mockResolvedValue([mike]));

    search('mik');
    await vi.advanceTimersByTimeAsync(300);

    expect(state()).toEqual({ loading: false, options: [mike], error: null, query: 'mik' });
  });

  test('a query shorter than the minimum clears the results without searching', async () => {
    const onSearch = vi.fn().mockResolvedValue([mike]);
    const { search, state } = setup(onSearch);

    search('mik');
    search('mi');
    await vi.advanceTimersByTimeAsync(300);

    expect(onSearch).not.toHaveBeenCalled();
    expect(state()).toEqual({ loading: false, options: [], error: null, query: 'mi' });
  });

  test('an older answer that arrives late does not replace the newer one', async () => {
    let answerMik: (options: ComboBoxOption[]) => void = () => {};
    const onSearch = vi.fn((query: string) =>
      query === 'mik'
        ? new Promise<ComboBoxOption[]>((resolve) => {
            answerMik = resolve;
          })
        : Promise.resolve([maria]),
    );
    const { search, state } = setup(onSearch);

    search('mik');
    await vi.advanceTimersByTimeAsync(300);
    search('mar');
    await vi.advanceTimersByTimeAsync(300);
    answerMik([mike]);
    await vi.advanceTimersByTimeAsync(0);

    expect(state()).toEqual({ loading: false, options: [maria], error: null, query: 'mar' });
  });

  test('a failed search shows its error and stops loading', async () => {
    const { search, state } = setup(vi.fn().mockRejectedValue(new Error('Search is down')));

    search('mik');
    await vi.advanceTimersByTimeAsync(300);

    expect(state()).toEqual({
      loading: false,
      options: [],
      error: 'Search is down',
      query: 'mik',
    });
  });
});
