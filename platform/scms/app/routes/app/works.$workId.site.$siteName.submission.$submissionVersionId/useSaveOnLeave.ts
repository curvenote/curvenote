import { useEffect, useRef, useState, type RefObject } from 'react';
import { useBlocker, useFetcher } from 'react-router';

type LeaveResult = { ok: true } | { error: string };

type PendingLeave = { before: LeaveResult | undefined };

export type SaveOnLeave = {
  error: string | undefined;
  stay: () => void;
  leave: () => void;
};

export function useSaveOnLeave(
  form: RefObject<HTMLFormElement | null>,
  action: string,
): SaveOnLeave {
  const fetcher = useFetcher<LeaveResult>();
  const pending = useRef<PendingLeave | undefined>(undefined);
  const [error, setError] = useState<string>();
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname,
  );
  const lastState = useRef(blocker.state);

  useEffect(() => {
    const result = fetcher.data;
    if (
      !pending.current ||
      fetcher.state !== 'idle' ||
      !result ||
      result === pending.current.before
    ) {
      return;
    }
    pending.current = undefined;
    if ('error' in result) {
      setError(result.error);
      return;
    }
    blocker.proceed?.();
  }, [fetcher.state, fetcher.data, blocker]);

  useEffect(() => {
    const blocked = blocker.state === 'blocked' && lastState.current !== 'blocked';
    lastState.current = blocker.state;
    if (!blocked || !form.current) {
      return;
    }
    const posted = new FormData(form.current);
    posted.set('intent', 'leave');
    pending.current = { before: fetcher.data };
    fetcher.submit(posted, { method: 'post', action });
  }, [blocker.state, form, fetcher, action]);

  const stay = () => {
    setError(undefined);
    blocker.reset?.();
  };
  const leave = () => {
    setError(undefined);
    blocker.proceed?.();
  };
  return { error, stay, leave };
}
