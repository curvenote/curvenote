// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const fetcher = vi.hoisted(() => ({ data: undefined as unknown }));

vi.mock('react-router', () => ({
  useFetcher: () => ({ state: 'idle', data: fetcher.data, submit: () => {} }),
}));

import { RemoveUpload } from './RemoveUpload.js';

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
});

function settledWith(data: unknown) {
  fetcher.data = data;
  const onSettled = vi.fn();
  root = createRoot(document.createElement('div'));
  act(() => root?.render(<RemoveUpload path="a/b.pdf" slot="figures" onSettled={onSettled} />));
  return onSettled;
}

describe('RemoveUpload', () => {
  it('settles with no failure when the server sent no error', () => {
    expect(settledWith({})).toHaveBeenCalledWith(undefined);
  });

  it('settles with the message of an error that has one', () => {
    expect(settledWith({ error: { message: 'Nope' } })).toHaveBeenCalledWith('Nope');
  });

  it('settles with an error that is a plain string', () => {
    const error = 'Work version not found in context';
    expect(settledWith({ error })).toHaveBeenCalledWith(error);
  });

  it('still fails, with a generic message, when the error has no message', () => {
    const error = { type: 'general', error: 'Failed to remove file', details: {} };
    expect(settledWith({ error })).toHaveBeenCalledWith('Could not remove the file');
  });
});
