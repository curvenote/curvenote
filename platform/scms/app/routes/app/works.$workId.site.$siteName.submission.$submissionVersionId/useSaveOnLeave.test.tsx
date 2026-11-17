// @vitest-environment jsdom
/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type * as ReactRouter from 'react-router';
import { useSaveOnLeave, type SaveOnLeave } from './useSaveOnLeave';

type FakeBlocker = { state: string; proceed: () => void; reset: () => void };
type FakeFetcher = { state: string; data: unknown; submit: (form: FormData, opts: object) => void };

let blocker: FakeBlocker;
let fetcher: FakeFetcher;

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useBlocker: () => ({ ...blocker }),
    useFetcher: () => ({ ...fetcher }),
  };
});

const checksAction = '/app/works/w_4f2a/site/test-site/submission/sv_81c2?step=3';

let leaving: SaveOnLeave;

function ChecksStep() {
  const form = useRef<HTMLFormElement>(null);
  leaving = useSaveOnLeave(form, checksAction);
  return (
    <form ref={form}>
      <input name="award" defaultValue="R01-GM123456" />
    </form>
  );
}

let container: HTMLDivElement;
let root: Root;

function render() {
  act(() => root.render(<ChecksStep />));
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  blocker = { state: 'unblocked', proceed: vi.fn(), reset: vi.fn() };
  fetcher = { state: 'idle', data: undefined, submit: vi.fn() };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  render();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function clickAwayAndAnswer(answer: unknown) {
  blocker.state = 'blocked';
  render();
  fetcher.state = 'submitting';
  render();
  fetcher = { ...fetcher, state: 'idle', data: answer };
  render();
}

describe('useSaveOnLeave', () => {
  it("saves the step's answers as a leave when a link takes the author away", () => {
    blocker.state = 'blocked';
    render();

    expect(fetcher.submit).toHaveBeenCalledTimes(1);
    const [posted, options] = vi.mocked(fetcher.submit).mock.calls[0];
    expect(posted.get('intent')).toBe('leave');
    expect(posted.get('award')).toBe('R01-GM123456');
    expect(options).toEqual({ method: 'post', action: checksAction });
  });

  it('saves once while the link stays held', () => {
    blocker.state = 'blocked';
    render();
    render();

    expect(fetcher.submit).toHaveBeenCalledTimes(1);
  });

  it('follows the link once the step is saved', () => {
    clickAwayAndAnswer({ ok: true });

    expect(blocker.proceed).toHaveBeenCalledTimes(1);
    expect(leaving.error).toBeUndefined();
  });

  it('holds the link and names the reason when the step is refused', () => {
    clickAwayAndAnswer({ error: 'Add the funder of award R01-GM123456' });

    expect(blocker.proceed).not.toHaveBeenCalled();
    expect(leaving.error).toBe('Add the funder of award R01-GM123456');
  });

  it('stays on the step when the author chooses to', () => {
    clickAwayAndAnswer({ error: 'Add the funder of award R01-GM123456' });

    act(() => leaving.stay());

    expect(blocker.reset).toHaveBeenCalledTimes(1);
    expect(blocker.proceed).not.toHaveBeenCalled();
    expect(leaving.error).toBeUndefined();
  });

  it('follows the link without saving when the author chooses to leave', () => {
    clickAwayAndAnswer({ error: 'Add the funder of award R01-GM123456' });

    act(() => leaving.leave());

    expect(blocker.proceed).toHaveBeenCalledTimes(1);
    expect(leaving.error).toBeUndefined();
  });

  it("doesn't follow a link on an answer from before the author clicked it", () => {
    fetcher = { ...fetcher, data: { ok: true } };
    render();
    blocker.state = 'blocked';
    render();
    render();

    expect(blocker.proceed).not.toHaveBeenCalled();
  });
});
