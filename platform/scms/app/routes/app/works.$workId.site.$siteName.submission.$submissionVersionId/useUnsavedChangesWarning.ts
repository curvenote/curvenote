import { useEffect, useRef, type RefObject } from 'react';

function formSnapshot(form: HTMLFormElement): string {
  const entries = [...new FormData(form)].map(([name, value]) => {
    if (typeof value === 'string') {
      return [name, value];
    }
    return [name, value.name];
  });
  return JSON.stringify(entries);
}

export function useUnsavedChangesWarning(
  form: RefObject<HTMLFormElement | null>,
  saved: unknown,
): void {
  const snapshot = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (form.current) {
      snapshot.current = formSnapshot(form.current);
    }
  }, [form, saved]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (form.current && snapshot.current !== formSnapshot(form.current)) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [form]);
}
