/**
 * The one log line for a jobs API limit (the rate limit uses it too).
 */
export type LimitPrincipalKind = 'user' | 'job' | 'workload' | 'anonymous';

export type LimitReport = {
  limit: 'payload_bytes' | 'payload_depth' | 'message_chars' | 'rate';
  mode: 'log' | 'enforce';
  /** The pathname only: never a query string. */
  route: { method: string; path: string };
  group: string;
  principal: LimitPrincipalKind;
  observed: number;
  max: number;
};

/** The route of a request as a report names it: method and pathname. */
export function limitRoute(request: Request): LimitReport['route'] {
  let path = '';
  try {
    path = new URL(request.url).pathname;
  } catch {
    path = '';
  }
  return { method: request.method, path };
}

/** `console.warn('[jobs-api-limits]', report)`. Never a body, token, id of a person or query string. */
export function reportLimit(report: LimitReport): void {
  console.warn('[jobs-api-limits]', report);
}
