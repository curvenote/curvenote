const SYSTEM_CODE_RE = /^[A-Z][A-Z0-9_]*$/;

/**
 * Names a request that got no answer by the error's name and its cause's system code
 * (`TypeError (ENOTFOUND)`). Never the messages: they repeat the URL, the host or the body.
 */
export function fetchFailureName(e: unknown): string {
  if (!(e instanceof Error)) {
    return 'network error';
  }
  const { cause } = e as Error & { cause?: { code?: unknown } };
  const code = cause?.code;
  if (typeof code === 'string' && SYSTEM_CODE_RE.test(code)) {
    return `${e.name} (${code})`;
  }
  return e.name;
}
