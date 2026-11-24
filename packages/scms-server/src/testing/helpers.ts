/** Small helpers the auth tests share. */

/** The thrown value from a rejected promise or throwing function, or undefined if none. */
export async function caught(fn: () => unknown): Promise<unknown> {
  try {
    await fn();
  } catch (err) {
    return err;
  }
  return undefined;
}

/** One console call's arguments joined into a string, for checking what a log line contains. */
export function serializeArgs(args: unknown[]): string {
  return args
    .map((a) => {
      if (typeof a === 'string') return a;
      if (a instanceof Error) return `${a.name}: ${a.message}`;
      if (a instanceof Response) return `Response ${a.status} ${a.statusText}`;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(' ');
}
